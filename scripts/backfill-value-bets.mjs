#!/usr/bin/env node
/**
 * BACKFILL DE VALUE BETS — cruza o que já está no banco e preenche `hub_value_bet`.
 *
 * POR QUE EXISTE
 * O cron do Hub roda com `oddsEnabled: false` (a Sportmonks free bloqueia odds),
 * então nenhuma análise nova chega a calcular valor esperado e `hub_value_bet`
 * fica vazia. Efeito visível: a página "melhores dicas" nasce sem dado e a tag
 * de "Valor" nunca aparece em jogo nenhum. Mas as odds JÁ estão gravadas em
 * `hub_bookmaker_odd` (sync manual/fallback) — falta só cruzar a probabilidade
 * de `hub_prediction` com o preço da casa. É isso que este script faz.
 *
 * NENHUMA CONTA NOVA
 * A matemática é a MESMA função do motor: `pickOpportunity` de
 * `src/lib/hub/model.ts`. Não existe segunda fórmula aqui para divergir da
 * produção — se o limiar de EV ou a escolha da odd de referência mudar no
 * motor, o backfill muda junto (e o `--dry-run` reprova o que não casar).
 *
 *   odd de referência = a da casa "pick" (Pinnacle); sem ela, a MAIOR odd
 *   valor (EV)        = p × odd − 1, exigindo >= 3%
 *   piso de prob.     = 30% (zebra de EV alto e acerto baixo fica fora)
 *   odd de break-even = 1/p
 *
 * A análise escolhida por jogo segue a MESMA régua da tela e do job
 * (`preferirAnalise`): maior versão ganha; empate fica com a `Final`.
 *
 * TRÊS PORTÕES ANTES DE GRAVAR
 *  1. `resumoDeGenerado` — análise sem marcador de amostra, ou com 0/0, é
 *     média da liga pura: mesmo xG para todo jogo da competição. Cruzar isso
 *     com odd real produz EV de 300%-500%. Aritmética certa, dica sem sentido.
 *  2. amostra mínima por lado (`--min-amostra`, padrão 6) — o piso de
 *     `amostraUtilizavel` (>0) só evita a média da liga; com 1-2 jogos o xG é
 *     ruído e também vira EV de 40-100%.
 *  3. teto de EV (`--max-ev`, padrão 50%) — EV absurdo é sintoma de modelo
 *     contra mercado, não de vantagem.
 * Os três recusam em vez de publicar, e o relatório mostra o motivo de cada
 * recusa. É a doutrina do produto: melhor a página não existir do que existir
 * com dado errado.
 *
 * COBERTURA DE ODDS — O QUE CADA FONTE ENTREGA (medido em 30/11, 17 jogos)
 *
 *   Premier League   Sportmonks   113-117 linhas · 17 casas · com Pinnacle
 *   LaLiga, Serie A,
 *   MLS              Bzzoiro      11 linhas      · 1 casa (consenso)
 *   Brasileirão A    Bzzoiro       3 linhas      · 1 casa · SÓ 1X2
 *
 * O Sportmonks só resolve fixture que conhece (na prática, a Premier League;
 * as outras dependem de sync de identidade time+data). Onde ele não entra, o
 * Bzzoiro cobre com preço consensual e sem Pinnacle.
 *
 * CONSEQUÊNCIA, E POR QUE NÃO GERA ANÁLISE ERRADA
 * O motor calcula Over 2.5, BTTS e dupla chance a partir do xG, não da odd —
 * então probabilidade existe em qualquer liga. O que muda é o MENU de picks:
 * `pickOpportunity` exige odd para a seleção, então no Brasileirão (só 1X2) a
 * dica sai de resultado e nunca de over/under. Seleção sem preço é descartada
 * em silêncio, não estimada. Resultado: menos candidatos, nenhum inventado.
 * Se um dia aparecer odd de Over 2.5 num jogo sem O/U no fornecedor, isso é
 * dado velho no banco, não conta nova — e cai no mesmo portão de amostra.
 *
 * E ela precisa PASSAR pelo portão da amostra (`resumoDeGenerado`). Análise
 * sem marcador de amostra, ou com 0/0, é média da liga pura: o xG é o mesmo
 * para todos os jogos da competição. Cruzar isso com odd real produz EV de
 * 300%–500% — aritmética correta e dica sem sentido. O portão é o mesmo do
 * app, então o backfill nunca publica o que a tela recusaria.
 *
 * O QUE GRAVA (E O QUE NÃO GRAVA)
 * Só `hub_value_bet`. `hub_opportunity` fica de fora de propósito: é o ledger
 * PÚBLICO de desempenho, e criar linha retroativa `pending` para jogo já
 * encerrado sujaria o histórico de acerto/lucro. A value bet é preço, não
 * aposta — o ledger continua sendo escrito só pelo job.
 *
 * ZERO REDE: não chama Sportmonks, ESPN nem nada. Só lê e escreve no Postgres.
 *
 * USO
 *   npm run hub:backfill-value -- --dry-run     # valida a matemática, não grava
 *   npm run hub:backfill-value                  # grava (idempotente)
 *   npm run hub:backfill-value -- --json        # saída para monitor
 *   npm run hub:backfill-value -- --limit 10    # só os 10 jogos mais recentes
 *
 * Escape hatches (depurar a conta, nunca publicar):
 *   --incluir-degeneradas · --min-amostra 0 · --max-ev 2
 *
 * Idempotente: `on conflict (analysis_id) do update` — rodar de novo recalcula
 * e sobrescreve com o preço atual, sem duplicar linha.
 *
 * Código de saída: 0 tudo válido · 1 validação reprovou (nada gravado).
 */
import "dotenv/config";
import pg from "pg";
import { pickOpportunity } from "../src/lib/hub/model.ts";
import { resumoDeGenerado } from "../src/lib/hub/amostra.ts";

/* ============================== ARGUMENTOS ============================== */

const args = process.argv.slice(2);
const temFlag = (nome) => args.includes(`--${nome}`);
const valorFlag = (nome) => {
  const i = args.indexOf(`--${nome}`);
  const v = i >= 0 ? args[i + 1] : null;
  return v && !v.startsWith("--") ? v : null;
};

const DRY_RUN = temFlag("dry-run");
const JSON_OUT = temFlag("json");
/** Escape hatch: inclui análises degeneradas (média da liga pura). Só para depurar a conta. */
const INCLUIR_DEGENERADAS = temFlag("incluir-degeneradas");
const LIMITE = Number(valorFlag("limit")) > 0 ? Math.floor(Number(valorFlag("limit"))) : null;

/** Mesmos limiares do motor — lidos uma vez para o relatório não divergir. */
const MIN_VALUE = 0.03;
const MIN_PROB = 0.3;

/**
 * Teto de EV aceitável.
 *
 * EV de 3% é valor; EV de 100% raramente é valor — é quase sempre o modelo
 * discordando do mercado por um fator de 2, o que acontece quando o xG sai de
 * uma amostra de 0-2 jogos e cai na média da liga. Publicar isso sob "melhores
 * dicas" seria vender erro de dado como vantagem. Recusar é a regra; quem
 * souber o que está fazendo sobe o teto com `--max-ev 2`.
 *
 * Lido com `!== null` porque `Number(null)` é 0 e o teto viraria zero em
 * silêncio — o mesmo tropeço já documentado em `api/cron/diario/route.ts`.
 */
const brutoMaxEv = valorFlag("max-ev");
const MAX_EV = brutoMaxEv !== null && Number.isFinite(Number(brutoMaxEv)) ? Number(brutoMaxEv) : 0.5;

/**
 * Amostra mínima por lado para a dica valer.
 *
 * `amostraUtilizavel` (src/lib/hub/amostra.ts) aceita >0 — o suficiente para
 * não ser média da liga pura. Não é o suficiente para PUBLICAR pick: com 1
 * jogo de cada lado o xG é ruído, e ruído contra preço real sai como EV de
 * 40-100%. Aqui o piso é o mesmo da média da liga (`MIN_JOGOS_MEDIA_LIGA`): 6
 * jogos é onde o histórico começa a dizer algo.
 */
const brutoAmostra = valorFlag("min-amostra");
const MIN_AMOSTRA = brutoAmostra !== null && Number.isFinite(Number(brutoAmostra)) ? Number(brutoAmostra) : 6;

/* ================================ BANCO ================================= */

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("❌ DATABASE_URL não definida");
  process.exit(2);
}

const client = new pg.Client({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false },
});

/* ============================== CONSULTAS =============================== */

/**
 * Uma análise "atual" por fixture, com a régua do app: maior versão; empate
 * vai para a `Final`. `DISTINCT ON` faz isso numa passada só.
 */
const SQL_ANALISES = `
  select distinct on (a.fixture_id)
         a.id            as analysis_id,
         a.fixture_id,
         a.analysis_type,
         a.version,
         a.summary
    from hub_analysis a
   where a.analysis_type in ('Preview', 'Final')
     and exists (select 1 from hub_bookmaker_odd o where o.fixture_id = a.fixture_id)
   order by a.fixture_id,
            a.version desc,
            case when a.analysis_type = 'Final' then 0 else 1 end,
            a.created_at desc
`;

/** Quantas fixtures têm odd e não têm análise nenhuma (ficam de fora, com motivo). */
const SQL_SEM_ANALISE = `
  select count(distinct o.fixture_id)::int as n
    from hub_bookmaker_odd o
   where not exists (select 1 from hub_analysis a where a.fixture_id = o.fixture_id)
`;

const SQL_ORFAS = `
  select v.analysis_id, a.id is not null as analise_existe
    from hub_value_bet v
    left join hub_analysis a on a.id = v.analysis_id
`;

const SQL_UPSERT = `
  insert into hub_value_bet
        (analysis_id, market, selection, probability, odds, value,
         max_playable_odds, is_hot_pick, is_substitution)
  values ($1, $2, $3, $4, $5, $6, $7, $8, false)
  on conflict (analysis_id) do update
     set market            = excluded.market,
         selection         = excluded.selection,
         probability       = excluded.probability,
         odds              = excluded.odds,
         value             = excluded.value,
         max_playable_odds = excluded.max_playable_odds,
         is_hot_pick       = excluded.is_hot_pick,
         is_substitution   = excluded.is_substitution
  returning (xmax = 0) as inserida
`;

/* ============================= MATEMÁTICA =============================== */

/**
 * Confere o candidato do motor contra a conta feita aqui do zero.
 * Devolve a lista de divergências (vazia = passou).
 */
function conferir(cand, predicoes, oddsDoJogo) {
  const falhas = [];
  const perto = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;

  if (cand.market === "DoubleChance") falhas.push("mercado excluído pelo motor");
  if (!(cand.probability >= MIN_PROB)) falhas.push(`probabilidade ${cand.probability} abaixo do piso ${MIN_PROB}`);

  // A seleção escolhida tem de existir nas predições e nas odds.
  const pred = predicoes.find((p) => p.market === cand.market && p.selection === cand.selection);
  if (!pred) falhas.push("seleção não está em hub_prediction");
  else if (pred.probability !== cand.probability) falhas.push("probabilidade não é a da predição");

  // Odd de referência: casa "pick"; sem ela, a MAIOR disponível.
  const linhas = oddsDoJogo[`${cand.market}|${cand.selection}`] ?? [];
  if (!linhas.length) falhas.push("seleção sem odd");
  const referencia = linhas.find((r) => r.isPick) ?? linhas.reduce((a, b) => (b.odds > a.odds ? b : a), linhas[0]);
  if (referencia && referencia.odds !== cand.odds) {
    falhas.push(`odd ${cand.odds} != referência ${referencia.odds}`);
  }

  // EV = p × odd − 1, arredondado a 4 casas pelo motor.
  if (referencia) {
    const ev = cand.probability * referencia.odds - 1;
    if (!perto(Number(ev.toFixed(4)), cand.value, 5e-4)) falhas.push(`EV ${cand.value} != ${ev.toFixed(4)}`);
    if (!(ev >= MIN_VALUE)) falhas.push(`EV ${ev.toFixed(4)} abaixo do limiar ${MIN_VALUE}`);
    // Odd de break-even: acima de 1/p o EV é positivo por definição.
    if (!perto(Number((1 / cand.probability).toFixed(2)), cand.maxPlayableOdds, 0.005)) {
      falhas.push(`maxPlayableOdds ${cand.maxPlayableOdds} != ${(1 / cand.probability).toFixed(2)}`);
    }
    if (!(cand.odds > 1.01)) falhas.push("odd sem sentido (<= 1.01)");
  }

  const hotEsperado = cand.value >= 0.12 && cand.probability >= 0.5;
  if (cand.isHotPick !== hotEsperado) falhas.push("selo hot pick inconsistente");

  return falhas;
}

/* ================================ MAIN ================================== */

async function main() {
  await client.connect();

  const [{ rows: analises }, { rows: semAnalise }] = await Promise.all([
    client.query(SQL_ANALISES),
    client.query(SQL_SEM_ANALISE),
  ]);

  const alvo = LIMITE ? analises.slice(0, LIMITE) : analises;
  const analiseIds = alvo.map((a) => a.analysis_id);
  const fixtureIds = alvo.map((a) => a.fixture_id);

  const [{ rows: predRows }, { rows: oddRows }] = await Promise.all([
    analiseIds.length
      ? client.query(
          `select analysis_id, market, selection, probability
             from hub_prediction
            where analysis_id = any($1::int[])`,
          [analiseIds],
        )
      : { rows: [] },
    fixtureIds.length
      ? client.query(
          `select fixture_id, market, selection, bookmaker, bookmaker_slug, odds, is_pick
             from hub_bookmaker_odd
            where fixture_id = any($1::int[])`,
          [fixtureIds],
        )
      : { rows: [] },
  ]);

  /* Índice de predições por análise — mesma forma que o motor consome. */
  const predPorAnalise = new Map();
  for (const r of predRows) {
    const arr = predPorAnalise.get(r.analysis_id) ?? [];
    arr.push({ market: r.market, selection: r.selection, probability: r.probability });
    predPorAnalise.set(r.analysis_id, arr);
  }

  /* Índice de odds por fixture — chave `mercado|seleção`, igual ao motor. */
  const oddsPorFixture = new Map();
  for (const r of oddRows) {
    const idx = oddsPorFixture.get(r.fixture_id) ?? {};
    const key = `${r.market}|${r.selection}`;
    (idx[key] ??= []).push({
      bookmaker: r.bookmaker,
      bookmakerSlug: r.bookmaker_slug,
      odds: Number(r.odds),
      isPick: r.is_pick,
    });
    oddsPorFixture.set(r.fixture_id, idx);
  }

  /* ------------------------------ por jogo ------------------------------ */

  const candidatos = [];
  const suspeitos = [];
  const amostraCurta = [];
  const problemas = [];
  const motivos = { sem_predicao: 0, sem_odd: 0, sem_valor: 0, degenerada: 0, amostra_curta: 0, ev_implausivel: 0 };
  let soma1x2Ruim = 0;

  for (const a of alvo) {
    /* Portão da amostra: sem histórico dos dois times o motor devolve a média
       da liga e todo jogo da competição tem a MESMA probabilidade. Não é
       "dica", é o mesmo número repetido — e contra odd real vira EV de 500%. */
    if (!INCLUIR_DEGENERADAS && resumoDeGenerado(a.summary)) {
      motivos.degenerada += 1;
      continue;
    }

    /* Segundo portão: amostra curta. Passar em `amostraUtilizavel` (>0) só
       garante que NÃO é a média da liga — não garante que dá para dica. */
    const amCasa = Number(a.summary?.sampleHome ?? 0);
    const amFora = Number(a.summary?.sampleAway ?? 0);
    if (!INCLUIR_DEGENERADAS && (amCasa < MIN_AMOSTRA || amFora < MIN_AMOSTRA)) {
      motivos.amostra_curta += 1;
      amostraCurta.push({ analysisId: a.analysis_id, fixtureId: a.fixture_id, amostra: `${amCasa}/${amFora}` });
      continue;
    }

    const predicoes = predPorAnalise.get(a.analysis_id) ?? [];
    const odds = oddsPorFixture.get(a.fixture_id) ?? {};
    if (!predicoes.length) {
      motivos.sem_predicao += 1;
      continue;
    }
    if (!Object.keys(odds).length) {
      motivos.sem_odd += 1;
      continue;
    }

    /* Sanidade do 1X2: as três seleções têm de somar ~100% do modelo. */
    const oneX2 = predicoes.filter((p) => p.market === "1X2");
    if (oneX2.length === 3) {
      const soma = oneX2.reduce((s, p) => s + p.probability, 0);
      if (Math.abs(soma - 1) > 0.01) soma1x2Ruim += 1;
    }
    for (const p of predicoes) {
      if (!Number.isFinite(p.probability) || p.probability < 0 || p.probability > 1) {
        problemas.push(`analysis ${a.analysis_id}: probabilidade fora de [0,1] (${p.probability})`);
      }
    }

    const cand = pickOpportunity(predicoes, odds);
    if (!cand) {
      motivos.sem_valor += 1;
      continue;
    }

    const falhas = conferir(cand, predicoes, odds);
    if (falhas.length) {
      problemas.push(`analysis ${a.analysis_id} (fixture ${a.fixture_id}): ${falhas.join("; ")}`);
      continue;
    }

    /* Barreira de plausibilidade: EV absurdo é sintoma de modelo xG errado. */
    if (cand.value > MAX_EV) {
      const implicita = 1 / cand.odds;
      motivos.ev_implausivel += 1;
      suspeitos.push({
        analysisId: a.analysis_id,
        fixtureId: a.fixture_id,
        pick: `${cand.market}:${cand.selection}`,
        probabilidade: cand.probability,
        odd: cand.odds,
        value: cand.value,
        prob_mercado: implicita,
        razao: cand.probability / implicita,
        xg_total: a.summary?.expectedTotalGoals ?? null,
        amostra: `${a.summary?.sampleHome ?? "?"}/${a.summary?.sampleAway ?? "?"}`,
      });
      continue;
    }

    candidatos.push({
      analysisId: a.analysis_id,
      fixtureId: a.fixture_id,
      tipo: a.analysis_type,
      ...cand,
    });
  }

  /* ------------------------------ gravação ------------------------------ */

  let inseridas = 0;
  let atualizadas = 0;
  if (!DRY_RUN && candidatos.length && !problemas.length) {
    await client.query("begin");
    try {
      for (const c of candidatos) {
        const r = await client.query(SQL_UPSERT, [
          c.analysisId,
          c.market,
          c.selection,
          c.probability,
          c.odds,
          c.value,
          c.maxPlayableOdds,
          c.isHotPick,
        ]);
        if (r.rows[0]?.inserida) inseridas += 1;
        else atualizadas += 1;
      }
      await client.query("commit");
    } catch (e) {
      await client.query("rollback");
      throw e;
    }
  }

  const { rows: orfas } = await client.query(SQL_ORFAS);
  const semDono = orfas.filter((o) => !o.analise_existe).length;

  /* ------------------------------- saída -------------------------------- */

  const reserva = candidatos.length
    ? candidatos.reduce((s, c) => s + c.value, 0) / candidatos.length
    : 0;
  const ordenados = [...candidatos].sort((a, b) => b.value - a.value);

  const relatorio = {
    modo: DRY_RUN ? "dry-run" : "gravar",
    fixtures_com_odd: semAnalise[0].n + (LIMITE ? 0 : 0),
    analises_avaliadas: alvo.length,
    candidatos: candidatos.length,
    hot_picks: candidatos.filter((c) => c.isHotPick).length,
    ev_implausivel: suspeitos.length,
    amostra_curta_amostra: amostraCurta.slice(0, 20),
    recusadas: suspeitos,
    ev_medio: Number(reserva.toFixed(4)),
    ev_maximo: ordenados[0] ? Number(ordenados[0].value.toFixed(4)) : null,
    inseridas,
    atualizadas,
    fora: { sem_analise: semAnalise[0].n, ...motivos },
    incluir_degeneradas: INCLUIR_DEGENERADAS,
    soma_1x2_fora_da_faixa: soma1x2Ruim,
    value_bet_sem_analise: semDono,
    problemas,
  };

  if (JSON_OUT) {
    console.log(JSON.stringify(relatorio, null, 2));
  } else {
    const linha = "─".repeat(64);
    console.log(`\n${DRY_RUN ? "🔍 DRY-RUN — nada foi gravado" : "💾 BACKFILL — gravando hub_value_bet"}`);
    console.log(linha);
    console.log(`análises avaliadas ......... ${relatorio.analises_avaliadas}`);
    console.log(`value bets encontradas ..... ${relatorio.candidatos}  (hot picks: ${relatorio.hot_picks})`);
    console.log(`EV médio ................... ${(relatorio.ev_medio * 100).toFixed(2)}%`);
    console.log(`EV máximo .................. ${relatorio.ev_maximo == null ? "—" : (relatorio.ev_maximo * 100).toFixed(2) + "%"}`);
    if (!DRY_RUN) console.log(`gravadas ................... ${inseridas} inseridas, ${atualizadas} atualizadas`);
    console.log(
      `fora: sem análise ${semAnalise[0].n} · degenerada ${motivos.degenerada} · amostra curta ${motivos.amostra_curta} · sem predição ${motivos.sem_predicao} · sem odd ${motivos.sem_odd} · sem valor ${motivos.sem_valor}`,
    );
    if (motivos.degenerada && !INCLUIR_DEGENERADAS) {
      console.log("   (degenerada = xG é a média da liga para todos os jogos; ver src/lib/hub/amostra.ts)");
    }
    if (motivos.amostra_curta) {
      console.log(`   (amostra curta = menos de ${MIN_AMOSTRA} jogos recentes de um dos lados)`);
    }
    console.log(`soma do 1X2 fora de 100% ... ${soma1x2Ruim}`);
    if (semDono) console.log(`⚠ value bets órfãs .......... ${semDono} (análise não existe mais)`);
    console.log(linha);

    if (ordenados.length) {
      const top = ordenados.slice(0, 15);
      const col = (s, n) => String(s).padEnd(n).slice(0, n);
      console.log(`${col("análise", 9)}${col("pick", 22)}${col("prob", 8)}${col("odd", 8)}${col("EV", 8)}hot`);
      for (const c of top) {
        console.log(
          col(c.analysisId, 9) +
            col(`${c.market}:${c.selection}`, 22) +
            col(`${(c.probability * 100).toFixed(1)}%`, 8) +
            col(c.odds.toFixed(2), 8) +
            col(`${(c.value * 100).toFixed(1)}%`, 8) +
            (c.isHotPick ? "🔥" : ""),
        );
      }
      if (ordenados.length > top.length) console.log(`… +${ordenados.length - top.length} value bets`);
    }

    if (suspeitos.length) {
      console.log(`\n⚠ ${suspeitos.length} recusada(s) por EV acima de ${(MAX_EV * 100).toFixed(0)}% (modelo x mercado):`);      const col = (s, n) => String(s).padEnd(n).slice(0, n);
      console.log(`  ${col("análise", 9)}${col("pick", 22)}${col("prob mod", 10)}${col("prob mkt", 10)}${col("razão", 8)}${col("xG", 6)}amostra`);
      for (const s of suspeitos.slice(0, 10)) {
        console.log(
          "  " +
            col(s.analysisId, 9) +
            col(s.pick, 22) +
            col(`${(s.probabilidade * 100).toFixed(1)}%`, 10) +
            col(`${(s.prob_mercado * 100).toFixed(1)}%`, 10) +
            col(s.razao.toFixed(2), 8) +
            col(s.xg_total ?? "—", 6) +
            s.amostra,
        );
      }
      console.log("  razão 2.0 = modelo diz o dobro do mercado. Amostra 0/2 em liga de 2.5 gols");
      console.log("  por jogo e xG de 4.8 não é vantagem: é modelo sem histórico do time.");
    }

    if (problemas.length) {
      console.log(`\n❌ ${problemas.length} problema(s) de validação:`);
      for (const p of problemas.slice(0, 20)) console.log(`   - ${p}`);
    } else {
      console.log("\n✅ validação: EV, odd de referência, break-even e selo hot conferem.");
      if (DRY_RUN) console.log("   rode sem --dry-run para gravar.");
    }
  }

  await client.end();
  process.exit(problemas.length ? 1 : 0);
}

main().catch(async (e) => {
  console.error("❌ backfill falhou:", e instanceof Error ? e.message : e);
  try {
    await client.end();
  } catch {
    /* já fechado */
  }
  process.exit(2);
});
