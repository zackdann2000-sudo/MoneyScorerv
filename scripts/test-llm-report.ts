/**
 * TESTE ISOLADO DO RELATÓRIO EM DUAS CAMADAS — aba "IA Analista".
 *
 * Puxa um jogo REAL que já está no banco, monta o insumo do quant
 * (`buildAnalystInput`) e roda a geração (`gerarAnaliseAnalista`): camada 1
 * (quant -> JSON de seis blocos) e camada 2 (editor -> peça final).
 *
 * Não faz build, não sobe servidor, não sincroniza nada. Só:
 *   1. lê hub_fixture / hub_fixture_context / hub_bookmaker_odd / hub_referee;
 *   2. roda o MESMO motor da tela (`runModel`, lib/model) — nada é recalculado
 *      por fora, senão o teste não prova nada sobre produção;
 *   3. chama o provedor de LLM (é o ponto do exercício) e imprime tudo.
 *
 *   npx tsx scripts/test-llm-report.ts                  # jogo recente automático
 *   npx tsx scripts/test-llm-report.ts 12345            # fixture específica
 *   npx tsx scripts/test-llm-report.ts --salvar         # grava em hub_ai_report
 *   npx tsx scripts/test-llm-report.ts --apenas-insumo  # sem LLM (só o JSON)
 *
 * Sem ANALYST_LLM_KEY no .env.local o script monta e imprime o insumo e para
 * com uma mensagem clara — é assim que dá para revisar o prompt sem gastar
 * chamada nenhuma.
 */
import "dotenv/config";
import { and, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { hubBookmakerOdd, hubFixture, hubFixtureContext, hubLeague, hubReferee, hubRefereeAppearance, hubTeam } from "@/db/hub-schema";
import { buildModelInputs } from "@/lib/hub/analysis";
import { ESTADOS_FINALIZADOS } from "@/lib/hub/amostra";
import type { MatchSample } from "@/lib/hub/model";
import { buildAnalystInput } from "@/lib/hub/analystInput";
import { analistaConfigurado, gerarAnaliseAnalista, modeloAnalista } from "@/lib/hub/analystReport";
import { BLOCOS_QUANT } from "@/lib/hub/analystTypes";
import { media } from "@/lib/arbitros";
import { runModel, type HistGame } from "@/lib/model";

const args = process.argv.slice(2);
const salvar = args.includes("--salvar");
const apenasInsumo = args.includes("--apenas-insumo");
const fixtureArg = args.find((a) => /^\d+$/.test(a));

/** Histórico do Hub (`MatchSample`) → formato do motor (`HistGame`). */
function histFromSamples(samples: MatchSample[]): HistGame[] {
  return samples.map((s, i) => {
    const home = s.location === "Home";
    const gf = Number(s.goalsFor);
    const ga = Number(s.goalsAgainst);
    return {
      id: `${s.date}-${s.opponent}-${i}`,
      date: s.date,
      league: "",
      home,
      gf,
      ga,
      res: gf > ga ? "V" : gf === ga ? "E" : "D",
      xgEst: null,
      oppXgEst: null,
      xgF: s.xgFor ?? null,
      xgA: s.xgAgainst ?? null,
      /* Fonte do xG não vem no sample do Hub: deixar null é mais honesto do
         que carimbar "understat" e mentir o rótulo na tela. */
      xgFonte: null,
      corners: null,
      oppCorners: null,
      yellow: null,
      red: null,
      oppYellow: null,
      fouls: null,
      oppFouls: null,
      sot: null,
      oppSot: null,
      shots: null,
      poss: null,
      htGf: null,
      htGa: null,
    } satisfies HistGame;
  });
}

/** "VVEDV" a partir das amostras (mais recente primeiro). */
const formaDe = (samples: MatchSample[], n = 5) =>
  samples
    .slice(0, n)
    .map((s) => (s.goalsFor > s.goalsAgainst ? "V" : s.goalsFor === s.goalsAgainst ? "E" : "D"))
    .join("");

/**
 * Escolhe uma fixture finalizada com amostra dos dois lados (e, se possível,
 * com odds). Rodar em jogo sem histórico produziria exatamente o λ médio da
 * liga — que o próprio motor recusa publicar, então não serve de teste.
 */
async function escolherFixture(): Promise<number> {
  const candidatas = await db
    .select({
      id: hubFixture.id,
      matchDate: hubFixture.matchDate,
      homeName: hubTeam.name,
      /** Quantas casas cotaram o jogo: fixture com odd exercita o bloco EDGE. */
      casas: sql<number>`(select count(*)::int from ${hubBookmakerOdd} where ${hubBookmakerOdd.fixtureId} = ${hubFixture.id})`,
    })
    .from(hubFixture)
    .innerJoin(hubTeam, eq(hubTeam.id, hubFixture.homeTeamId))
    .where(inArray(hubFixture.liveState, [...ESTADOS_FINALIZADOS]))
    .orderBy(desc(sql`case when (select count(*) from ${hubBookmakerOdd} where ${hubBookmakerOdd.fixtureId} = ${hubFixture.id}) > 0 then 1 else 0 end`), desc(hubFixture.matchDate))
    .limit(40);

  for (const c of candidatas) {
    try {
      const { home, away } = await buildModelInputs(c.id);
      if (home.matches.length >= 6 && away.matches.length >= 6) {
        console.log(
          `→ fixture escolhida: #${c.id} ${c.homeName} (amostra ${home.matches.length}×${away.matches.length}, ${c.casas} casa(s) cotando)`,
        );
        return c.id;
      }
    } catch {
      /* fixture sem histórico completo: tenta a próxima */
    }
  }
  throw new Error("Nenhuma fixture finalizada com amostra suficiente (6 jogos por lado) no banco.");
}

async function main() {
  const fixtureId = fixtureArg ? Number(fixtureArg) : await escolherFixture();

  /* ------------------------------ dados do jogo ------------------------------ */
  const [jogo] = await db
    .select({
      id: hubFixture.id,
      matchDate: hubFixture.matchDate,
      homeName: hubTeam.name,
      leagueName: hubLeague.name,
    })
    .from(hubFixture)
    .innerJoin(hubTeam, eq(hubTeam.id, hubFixture.homeTeamId))
    .innerJoin(hubLeague, eq(hubLeague.id, hubFixture.leagueId))
    .where(eq(hubFixture.id, fixtureId))
    .limit(1);
  if (!jogo) throw new Error(`Fixture ${fixtureId} não encontrada.`);

  const { home, away } = await buildModelInputs(fixtureId);

  const [ctxRow] = await db
    .select({ h2h: hubFixtureContext.h2h })
    .from(hubFixtureContext)
    .where(eq(hubFixtureContext.fixtureId, fixtureId))
    .limit(1);

  const odds = await db
    .select({
      market: hubBookmakerOdd.market,
      selection: hubBookmakerOdd.selection,
      bookmaker: hubBookmakerOdd.bookmaker,
      bookmakerSlug: hubBookmakerOdd.bookmakerSlug,
      odds: hubBookmakerOdd.odds,
      isPick: hubBookmakerOdd.isPick,
    })
    .from(hubBookmakerOdd)
    .where(eq(hubBookmakerOdd.fixtureId, fixtureId));

  /* Árbitro: o Hub guarda o jogo apitado (`hub_referee_appearance`) por nome dos
     times. Sem aparição casada, `null` — o quant declara a lacuna. */
  const [ref] = await db
    .select({
      nome: hubReferee.nome,
      jogos: hubReferee.jogos,
      amarelos: hubReferee.amarelos,
      vermelhos: hubReferee.vermelhos,
      fonte: hubReferee.fonte,
    })
    .from(hubRefereeAppearance)
    .innerJoin(hubReferee, eq(hubReferee.id, hubRefereeAppearance.refereeId))
    .where(and(ilike(hubRefereeAppearance.homeName, `%${home.teamName}%`), ilike(hubRefereeAppearance.awayName, `%${away.teamName}%`)))
    .orderBy(desc(hubRefereeAppearance.matchDate))
    .limit(1);

  /* ------------------------------ motor ------------------------------ */
  const mediaGolsLiga = (home.leagueGoalAvg + away.leagueGoalAvg) || 2.65;
  const analysis = runModel(
    home.teamName,
    away.teamName,
    histFromSamples(home.matches),
    histFromSamples(away.matches),
    mediaGolsLiga,
    { games: (ctxRow?.h2h?.recent ?? []).map((g) => ({ date: g.date, homeScore: g.homeScore, awayScore: g.awayScore })) },
    null,
    undefined,
    null,
    { dataJogo: jogo.matchDate },
  );

  /* ------------------------------ insumo do quant ------------------------------ */
  const entrada = buildAnalystInput(analysis, {
    casa: home.teamName,
    fora: away.teamName,
    liga: jogo.leagueName,
    dataJogo: jogo.matchDate,
    forma: { home: formaDe(home.matches), away: formaDe(away.matches) },
    odds,
    arbitro: ref
      ? {
          nome: ref.nome,
          cartoesPorJogo: media((ref.amarelos ?? 0) + (ref.vermelhos ?? 0), ref.jogos),
          amostra: ref.jogos,
          fonte: ref.fonte,
        }
      : null,
    h2h: ctxRow?.h2h
      ? {
          matches: ctxRow.h2h.matches,
          homeWins: ctxRow.h2h.homeWins,
          draws: ctxRow.h2h.draws,
          awayWins: ctxRow.h2h.awayWins,
          avgTotalGoals: ctxRow.h2h.avgTotalGoals,
        }
      : null,
  });

  console.log(`\n${"=".repeat(64)}\n${home.teamName} x ${away.teamName} — ${jogo.leagueName} (fixture ${fixtureId})`);
  console.log(`modelo: ${analysis.model_type} · confiança ${analysis.confidence} · amostra ${analysis.sample.home}×${analysis.sample.away}`);
  console.log(`odds no banco: ${odds.length} linha(s) · árbitro: ${ref?.nome ?? "indisponível"}`);
  console.log(`${"=".repeat(64)}\n\n--- INSUMO DO QUANT (o que a LLM recebe) ---`);
  console.log(JSON.stringify(entrada, null, 2));

  if (apenasInsumo) {
    console.log("\n(--apenas-insumo: nenhuma chamada de LLM feita, nada gravado)");
    await db.$client?.end?.();
    return;
  }

  /* ------------------------------ duas camadas ------------------------------ */
  if (!analistaConfigurado()) {
    console.log(
      [
        "",
        "⚠ ANALYST_LLM_KEY ausente no .env.local — nenhuma chamada feita.",
        "  Coloque a chave e rode de novo:",
        "    ANALYST_LLM_KEY=...            (obrigatória)",
        "    ANALYST_LLM_BASE_URL=...       (default https://openrouter.ai/api/v1)",
        "    ANALYST_LLM_MODEL=...          (default google/gemini-2.5-flash)",
      ].join("\n"),
    );
    await db.$client?.end?.();
    return;
  }

  console.log(`\n--- CHAMANDO A LLM (${modeloAnalista()}) — camada 1 (quant) + camada 2 (editor) ---`);
  const t0 = Date.now();
  const relatorio = await gerarAnaliseAnalista(entrada, { fixtureId, salvar });
  console.log(`⏱  ${((Date.now() - t0) / 1000).toFixed(1)}s · auditoria ${salvar ? "gravada" : "não gravada (use --salvar)"}`);

  if (!relatorio) {
    console.error("❌ geração devolveu null — veja o erro acima (provedor, chave ou JSON inválido).");
    await db.$client?.end?.();
    process.exitCode = 1;
    return;
  }

  console.log(`\n${"=".repeat(64)}\nCAMADA 1 — QUANT (${BLOCOS_QUANT.map((b) => b.rotulo).join(" · ")})\n${"=".repeat(64)}`);
  console.log(JSON.stringify(relatorio.quant, null, 2));

  console.log(`\n${"=".repeat(64)}\nCAMADA 2 — EDITOR (${relatorio.texto.palavras} palavras)\n${"=".repeat(64)}`);
  const t = relatorio.texto;
  console.log(`\n[TÍTULO]\n${t.titulo ?? "(sem título)"}`);
  console.log(`\n[LEAD]\n${t.lead ?? "—"}`);
  console.log(`\n[CONTEXTO]\n${t.contexto ?? "—"}`);
  console.log(`\n[LEITURA]\n${t.leitura ?? "—"}`);
  console.log(`\n[RECOMENDAÇÃO]\n${t.recomendacao ?? "—"}`);
  console.log(`\n[O QUE PODE DAR ERRADO]\n${t.risco ?? "—"}`);

  if (!t.titulo && !t.contexto && !t.recomendacao) {
    console.log("\n⚠ nenhum marcador reconhecido — texto bruto do editor:\n" + t.bruto);
  }

  const faltando = BLOCOS_QUANT.filter((b) => !JSON.stringify(relatorio.quant[b.id as keyof typeof relatorio.quant]).replace(/[^\w]/g, ""));
  console.log(`\nblocos vazios: ${faltando.length ? faltando.map((b) => b.rotulo).join(", ") : "nenhum"}`);
  console.log(`veredito final: ${relatorio.quant.veredito.acao} (confiança ${relatorio.quant.confianca.score}/100)`);

  await db.$client?.end?.();
}

main().catch((e) => {
  console.error(`❌ ${e?.message ?? e}`);
  process.exit(1);
});
