#!/usr/bin/env node
/**
 * BACKFILL HISTÓRICO DE FIXTURES — por dia, em passadas, sem tocar em odds.
 *
 * POR QUE EXISTE
 * O motor precisa de histórico POR TIME para sair da média da liga. Hoje a base
 * tem 192 jogos finalizados espalhados e, medido em 30/11, ZERO dos 64 times
 * com jogo nos próximos 5 dias tinha os 6 jogos recentes que `MIN_JOGOS_MEDIA_LIGA`
 * exige. Sem isso o xG é ruído, o EV sai de 40-100% e o backfill de value bets
 * (correto) recusa tudo — que é o comportamento desejado.
 *
 * Só FIXTURES. Nada de odds, escalação, contexto ou análise: odds custam ~20s
 * por jogo no Sportmonks e não é isso que está faltando (a cobertura de odds já
 * foi medida em 100%). Aqui o insumo é placar finalizado.
 *
 * PASSADA INCREMENTAL, NÃO REPETIDA
 * `--de 30 --ate 1` cobre de hoje-30 até ontem. A segunda passada é
 * `--de 60 --ate 31`, a terceira `--de 90 --ate 61`: 90 chamadas no total, não
 * 30+60+90=180. Dias que já têm fixture no banco são PULADOS (uma consulta
 * resolve), então repetir uma passada custa quase nada — `--refazer` ignora
 * isso.
 *
 * RITMO
 * Uma chamada ao fornecedor por dia (a ESPN responde o dia inteiro de uma vez,
 * todas as ligas do catálogo) com `--pausa` entre elas. Padrão 5s: 30 dias dão
 * ~4-6 min no aparelho, sem rajada de rede. `--de`/`--ate` são relativos a
 * hoje em UTC, a mesma régua de `isoDate` no sync-runner.
 *
 *   node scripts/backfill-historico.mjs --de 30 --ate 1
 *   npm run hub:backfill-historico -- --de 60 --ate 31 --pausa 5000
 *   npm run hub:backfill-historico -- --de 30 --ate 1 --json
 *
 * O relatório final é o que importa: quantos times cruzam o piso de 6 jogos.
 */
import "dotenv/config";
import pg from "pg";
import { syncFixturesCascade } from "../src/lib/hub/cascade.ts";

/* ============================== ARGUMENTOS ============================== */

const args = process.argv.slice(2);
const num = (nome, padrao) => {
  const i = args.indexOf(`--${nome}`);
  const v = i >= 0 ? args[i + 1] : null;
  return v && !v.startsWith("--") && Number.isFinite(Number(v)) ? Number(v) : padrao;
};
const tem = (nome) => args.includes(`--${nome}`);

const DE = Math.max(1, Math.floor(num("de", 30)));
const ATE = Math.max(1, Math.floor(num("ate", 1)));
const PAUSA_MS = Math.max(0, Math.floor(num("pausa", 5000)));
/**
 * Piso de fixtures para considerar o dia já coberto.
 *
 * Pular por "tem 1 fixture" congelaria um dia mal sincronizado: o time contaria
 * 1 jogo onde houve 10, e amostra subcontada é pior que amostra ausente (não
 * aparece em `skipped` nenhum). Dias cheios da base têm 11-54 jogos, então 8 é
 * o piso conservador.
 */
const MIN_DIA = Math.max(0, Math.floor(num("min-jogos-dia", 8)));
const REFAZER = tem("refazer");
const JSON_OUT = tem("json");

if (DE <= ATE) {
  console.error(`❌ janela inválida: --de ${DE} precisa ser maior que --ate ${ATE} (offsets negativos a partir de hoje)`);
  process.exit(2);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("❌ DATABASE_URL não definida");
  process.exit(2);
}
const client = new pg.Client({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false },
});

const isoDate = (offset) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/* ============================== RELATÓRIO =============================== */

/**
 * Quantos times cruzam o piso de 6 jogos finalizados em 90 dias.
 *
 * Dois escopos, porque respondem perguntas diferentes:
 *  - `proximos`: times que jogam nos próximos 5 dias. É o que decide se dá para
 *    publicar dica — time sem histórico não sustenta pick hoje.
 *  - `todos`: base inteira, mostra se o backfill está repovoando o geral.
 */
async function coberturaTimes() {
  const { rows } = await client.query(`
    with futuros as (
      select home_team_id as t from hub_fixture where match_date >= now() and match_date < now() + interval '5 days'
      union
      select away_team_id from hub_fixture where match_date >= now() and match_date < now() + interval '5 days'
    ),
    por_time as (
      select t.t,
             count(f.id) filter (where f.live_state = 'FT'
                                 and f.match_date >= now() - interval '90 days')::int as n
        from (select t from futuros union select distinct home_team_id from hub_fixture union select distinct away_team_id from hub_fixture) t
        left join hub_fixture f on (f.home_team_id = t.t or f.away_team_id = t.t)
       group by t.t
    )
    select
      (select count(*)::int from futuros) as times_futuros,
      (select count(*)::int from por_time p where p.t in (select t from futuros) and p.n >= 6) as futuros_com_6,
      (select count(*)::int from por_time) as times_total,
      (select count(*)::int from por_time where n >= 6) as total_com_6,
      (select round(avg(n)::numeric, 1) from por_time p where p.t in (select t from futuros)) as media_futuros,
      (select max(n)::int from por_time p where p.t in (select t from futuros)) as max_futuros
  `);
  return rows[0];
}

/* ================================ MAIN ================================== */

async function main() {
  await client.connect();

  /* Um mapa dia -> quantos jogos já existem: repetir passada fica barato e
     dia mal sincronizado não é congelado. */
  const jaTem = new Map();
  if (!REFAZER) {
    const { rows } = await client.query(
      `select to_char((match_date at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD') as dia,
              count(*)::int as n
         from hub_fixture
        where match_date >= now() - interval '120 days'
        group by 1`,
    );
    for (const r of rows) jaTem.set(r.dia, r.n);
  }

  const antes = await coberturaTimes();
  const inicio = Date.now();
  const porDia = [];
  let criados = 0;
  let descartados = 0;
  let pulados = 0;

  const offsets = [];
  for (let o = -DE; o <= -ATE; o += 1) offsets.push(o);

  console.log(`\n▶ backfill histórico: ${offsets.length} dia(s) — ${isoDate(-DE)} … ${isoDate(-ATE)} · pausa ${PAUSA_MS}ms\n`);

  let i = 0;
  for (const offset of offsets) {
    i += 1;
    const dia = isoDate(offset);

    if ((jaTem.get(dia) ?? 0) >= MIN_DIA) {
      pulados += 1;
      console.log(`  [${String(i).padStart(2)}/${offsets.length}] ${dia}  já tem ${jaTem.get(dia)} jogos — pulado`);
      continue;
    }

    const t0 = Date.now();
    try {
      const r = await syncFixturesCascade(dia);
      criados += r.created ?? 0;
      descartados += r.discarded ?? 0;
      porDia.push({ dia, source: r.source, created: r.created ?? 0, discarded: r.discarded ?? 0, ms: Date.now() - t0 });
      console.log(
        `  [${String(i).padStart(2)}/${offsets.length}] ${dia}  ${String(r.created ?? 0).padStart(3)} jogos` +
          `  (fora do catálogo: ${r.discarded ?? 0})  ${r.source ?? "?"}  ${Date.now() - t0}ms`,
      );
    } catch (e) {
      porDia.push({ dia, erro: String(e?.message ?? e).slice(0, 160), ms: Date.now() - t0 });
      console.log(`  [${String(i).padStart(2)}/${offsets.length}] ${dia}  ❌ ${String(e?.message ?? e).slice(0, 120)}`);
    }

    /* Pausa entre requisições: uma rajada de 30 chamadas seguidas em rede móvel
       é o que trava o aparelho (e o que o fornecedor corta por abuso). */
    if (i < offsets.length) await dormir(PAUSA_MS);
  }

  const depois = await coberturaTimes();
  const duracaoS = Math.round((Date.now() - inicio) / 1000);

  const relatorio = {
    janela: { de: isoDate(-DE), ate: isoDate(-ATE), dias: offsets.length, pausa_ms: PAUSA_MS },
    duracao_s: duracaoS,
    dias_pulados: pulados,
    jogos_criados: criados,
    fora_do_catalogo: descartados,
    dias_com_erro: porDia.filter((d) => d.erro).length,
    times: {
      proximos_5_dias: depois.times_futuros,
      com_6_ou_mais_antes: antes.futuros_com_6,
      com_6_ou_mais_depois: depois.futuros_com_6,
      media_jogos_antes: Number(antes.media_futuros ?? 0),
      media_jogos_depois: Number(depois.media_futuros ?? 0),
      max_jogos_antes: antes.max_futuros ?? 0,
      max_jogos_depois: depois.max_futuros ?? 0,
      base_total_com_6: depois.total_com_6,
    },
  };

  if (JSON_OUT) {
    console.log(JSON.stringify(relatorio, null, 2));
  } else {
    const linha = "─".repeat(66);
    console.log(`\n${linha}`);
    console.log(`passada ${relatorio.janela.de} … ${relatorio.janela.ate} · ${duracaoS}s · ${criados} jogo(s) criado(s)`);
    console.log(`dias pulados (já tinham fixture): ${pulados} · fora do catálogo: ${descartados} · erros: ${relatorio.dias_com_erro}`);
    console.log(`${linha}`);
    console.log("TIMES QUE JOGAM NOS PRÓXIMOS 5 DIAS");
    console.log(`  com 6+ jogos:  ${antes.futuros_com_6} → ${depois.futuros_com_6}  (de ${depois.times_futuros} times)`);
    console.log(`  média/jogos:   ${antes.media_futuros ?? 0} → ${depois.media_futuros ?? 0}`);
    console.log(`  máximo:        ${antes.max_futuros ?? 0} → ${depois.max_futuros ?? 0}`);
    console.log(`BASE INTEIRA: ${depois.total_com_6} time(s) com 6+ jogos`);
    console.log(linha);
    const promissor = depois.futuros_com_6 >= 10;
    console.log(promissor ? "✅ promissor — vale seguir para a próxima passada" : "⚠ ainda magro — avalie seguir para 60/90");
  }

  await client.end();
  process.exit(0);
}

main().catch(async (e) => {
  console.error("❌ backfill histórico falhou:", e instanceof Error ? e.message : e);
  try {
    await client.end();
  } catch {
    /* já fechado */
  }
  process.exit(2);
});
