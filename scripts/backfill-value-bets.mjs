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
  const problemas = [];
  const motivos = { sem_predicao: 0, sem_odd: 0, sem_valor: 0, degenerada: 0 };
  let soma1x2Ruim = 0;

  for (const a of alvo) {
    /* Portão da amostra: sem histórico dos dois times o motor devolve a média
       da liga e todo jogo da competição tem a MESMA probabilidade. Não é
       "dica", é o mesmo número repetido — e contra odd real vira EV de 500%. */
    if (!INCLUIR_DEGENERADAS && resumoDeGenerado(a.summary)) {
      motivos.degenerada += 1;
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
      `fora: sem análise ${semAnalise[0].n} · degenerada ${motivos.degenerada} · sem predição ${motivos.sem_predicao} · sem odd ${motivos.sem_odd} · sem valor ${motivos.sem_valor}`,
    );
    if (motivos.degenerada && !INCLUIR_DEGENERADAS) {
      console.log("   (degenerada = xG é a média da liga para todos os jogos; ver src/lib/hub/amostra.ts)");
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
