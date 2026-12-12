#!/usr/bin/env node
/**
 * Testes de src/lib/hub/analystTypes.ts + analystInput.ts — arquitetura
 * quantitativa da aba "IA Analista" (camada pura, sem LLM).
 *
 *   ./scripts/unit-tests.sh analista
 *
 * Cobre o que quebra sem ninguém ver:
 *   1. `normalizarQuant` não lança com JSON torto (null, array, "48%", "1,85");
 *   2. a Regra do Freio de Mão é do CÓDIGO: confiança < 60 rebaixa "aposta"
 *      para "sem_aposta", mesmo quando o modelo respondeu "aposta";
 *   3. bloco ausente vira null/vazio — nunca um número inventado;
 *   4. `lerTextoEditor` lê os seis marcadores com e sem acento/colchete e
 *      nunca perde o texto quando não há marcador;
 *   5. `buildAnalystInput` preenche xG/descanso/árbitro e transforma o que
 *      falta em null (lacuna declarada), com Pinnacle na frente das odds.
 */
const { normalizarQuant, quantTemConteudo, lerTextoEditor, num, lista } = require("./analystTypes.js");
const { buildAnalystInput } = require("./analystInput.js");
const { CONFIANCA_MINIMA } = require("../prompts/analystPrompts.js");

let ok = 0;
const falhas = [];
const t = (nome, fn) => {
  try {
    fn();
    ok++;
  } catch (e) {
    falhas.push(`${nome}: ${e.message}`);
  }
};
const eq = (a, b, msg = "") => {
  const sa = JSON.stringify(a);
  const sb = JSON.stringify(b);
  if (sa !== sb) throw new Error(`${msg} esperado ${sb}, veio ${sa}`);
};

/* ---------------- 1. tolerância do parser ---------------- */

t("normalizarQuant(null) devolve os seis blocos vazios", () => {
  const q = normalizarQuant(null);
  eq(Object.keys(q).sort(), ["confianca", "edge", "mercado", "modelo", "times", "veredito"]);
  eq(q.veredito.acao, "sem_aposta", "sem confiança não existe aposta");
  eq(q.confianca.score, 0);
  eq(quantTemConteudo(q), false);
});

t("normalizarQuant lê '48%', '1,85' e ignora lixo", () => {
  eq(num("48%"), 48);
  eq(num("1,85"), 1.85);
  eq(num(""), null);
  eq(num("abc"), null);
  eq(num(NaN), null);
  eq(lista(["a", "", " b "]), ["a", "b"]);
  eq(lista("a"), []);
});

t("normalizarQuant aceita spectrum de tipos errados sem lançar", () => {
  const q = normalizarQuant({ mercado: "1X2", times: [1, 2], modelo: 3, edge: null, confianca: "alta", veredito: 7 });
  eq(q.mercado.mercado_principal, null);
  eq(q.times.casa.forma, null);
  eq(q.modelo.prob_casa, null);
  eq(q.edge.existe, false);
  eq(q.veredito.acao, "sem_aposta");
});

/* ---------------- 2. freio de mão ---------------- */

t("confiança abaixo do piso rebaixa aposta para sem_aposta", () => {
  const q = normalizarQuant({
    confianca: { score: CONFIANCA_MINIMA - 1, justificativa: "amostra curta" },
    veredito: { acao: "aposta", mercado: "1X2", selecao: "Home", stake_pct: 2, resumo: "entrar" },
  });
  eq(q.veredito.acao, "sem_aposta");
  eq(q.veredito.stake_pct, null, "sem aposta não carrega stake");
  if (!/rebaixado/.test(q.confianca.justificativa)) throw new Error("o rebaixamento precisa ficar registrado");
});

t("confiança no piso mantém a aposta", () => {
  const q = normalizarQuant({
    confianca: { score: CONFIANCA_MINIMA },
    veredito: { acao: "aposta", mercado: "1X2", selecao: "Home", stake_pct: 1.5 },
  });
  eq(q.veredito.acao, "aposta");
  eq(q.veredito.stake_pct, 1.5);
});

t("modelo que pede 'sem_aposta' com confiança alta continua sem aposta", () => {
  const q = normalizarQuant({ confianca: { score: 90 }, veredito: { acao: "sem_aposta" } });
  eq(q.veredito.acao, "sem_aposta");
});

t("score fora da faixa é preso em 0..100", () => {
  eq(normalizarQuant({ confianca: { score: 480 } }).confianca.score, 100);
  eq(normalizarQuant({ confianca: { score: -12 } }).confianca.score, 0);
});

/* ---------------- 3. texto do editor ---------------- */

t("lerTextoEditor quebra os seis marcadores", () => {
  const txt = [
    "[TÍTULO] Flamengo x Palmeiras: modelo vê 2,67 gols",
    "[LEAD] O modelo projeta jogo aberto.",
    "[CONTEXTO] A Pinnacle cota 1,85.",
    "[LEITURA] 48% / 27% / 25%.",
    "[RECOMENDAÇÃO] Over 2.5 acima de 1,90.",
    "[O QUE PODE DAR ERRADO] Lacuna: linha de fechamento indisponível.",
  ].join("\n");
  const e = lerTextoEditor(txt);
  eq(e.titulo, "Flamengo x Palmeiras: modelo vê 2,67 gols");
  eq(e.lead, "O modelo projeta jogo aberto.");
  eq(e.contexto, "A Pinnacle cota 1,85.");
  eq(e.leitura, "48% / 27% / 25%.");
  eq(e.recomendacao, "Over 2.5 acima de 1,90.");
  eq(e.risco, "Lacuna: linha de fechamento indisponível.");
  if (e.palavras < 20) throw new Error("contagem de palavras errada");
});

t("lerTextoEditor aceita marcador sem acento e sem colchete", () => {
  const e = lerTextoEditor("TITULO: Jogo X\nLEAD: leitura curta\nO QUE PODE DAR ERRADO: chuva");
  eq(e.titulo, "Jogo X");
  eq(e.lead, "leitura curta");
  eq(e.risco, "chuva");
});

t("lerTextoEditor sem marcador devolve o bruto no lead", () => {
  const e = lerTextoEditor("Um parágrafo solto do editor.");
  eq(e.lead, "Um parágrafo solto do editor.");
  eq(e.titulo, null);
});

t("lerTextoEditor com string vazia não quebra", () => {
  const e = lerTextoEditor("");
  eq(e.palavras, 0);
  eq(e.bruto, "");
});

/* ---------------- 4. montagem do insumo ---------------- */

const analysisFake = (over = {}) => ({
  status: "ok",
  model_type: "dc-poisson-1.0",
  sample: { home: 10, away: 9, leagueAvg: 2.6 },
  lambdaHome: 1.55,
  lambdaAway: 1.12,
  xg: { home: 1.5, away: 1.1, coverage: 0.8, fonte: "understat" },
  extras: { cards: { lambda: 4.3, probs: [], sample: 10 }, corners: { lambda: 9.8, probs: [], sample: 10 } },
  probs: { home: 0.48, draw: 0.27, away: 0.25, over25: 0.55, under25: 0.45, btts: 0.52 },
  topScores: [{ score: "2-1", p: 9.2 }],
  confidence: "média",
  factors: ["forma recente pesa mais", "  "],
  rates: {
    home: { xgF: 1.62, xgA: 1.05 },
    away: { xgF: 1.18, xgA: 1.4 },
  },
  fadiga: { fatorCasa: 1, fatorFora: 0.95, casa: { dias: 6, cansado: false }, fora: { dias: 3, cansado: true }, aviso: "Fora jogou há 3 dias" },
  desfalques: { detalheCasa: null, detalheFora: "Artilheiro fora (→ -8% no ataque)" },
  rotacao: null,
  ausencias: null,
  ...over,
});

const ctxFake = (over = {}) => ({
  casa: "Flamengo",
  fora: "Palmeiras",
  liga: "bra.1",
  dataJogo: "2026-05-01T22:00:00.000Z",
  forma: { home: "VVEDV", away: "DVVED" },
  odds: [
    { market: "1X2", selection: "Home", bookmaker: "Bet365", bookmakerSlug: "bet365", odds: 1.9, isPick: false },
    { market: "1X2", selection: "Home", bookmaker: "Pinnacle", bookmakerSlug: "pinnacle", odds: 1.85, isPick: true },
    { market: "Over/Under", selection: "Over 2.5", bookmaker: "Pinnacle", bookmakerSlug: "pinnacle", odds: 1.95 },
    { market: "1X2", selection: "Away", bookmaker: "CasaQuebrada", bookmakerSlug: "quebrada", odds: 0.9 },
  ],
  arbitro: { nome: "Raphael Claus", cartoesPorJogo: 4.8, amostra: 12, fonte: "apitou" },
  h2h: { matches: 5, homeWins: 2, draws: 2, awayWins: 1, avgTotalGoals: 2.4 },
  geradoEm: "2026-04-30T12:00:00.000Z",
  ...over,
});

t("buildAnalystInput leva xG, descanso e árbitro", () => {
  const i = buildAnalystInput(analysisFake(), ctxFake());
  eq(i.jogo.casa, "Flamengo");
  eq(i.xg_for_10.casa, 1.62);
  eq(i.xg_for_10.xg_contra_fora, 1.4);
  eq(i.descanso.fora_dias, 3);
  eq(i.arbitro.cartoes_por_jogo, 4.8);
  eq(i.forma.casa, "VVEDV");
  eq(i.mercado.casa_referencia, "Pinnacle");
  eq(i.modelo.gols_esperados, 2.67);
  eq(i.modelo.cartoes_esperados, 4.3);
  eq(i.desfalques, ["Artilheiro fora (→ -8% no ataque)"]);
});

t("buildAnalystInput põe Pinnacle na frente e descarta odd inválida", () => {
  const i = buildAnalystInput(analysisFake(), ctxFake());
  eq(i.mercado.tem_odd, true);
  eq(i.mercado.linhas[0].slug, "pinnacle");
  if (i.mercado.linhas.some((l) => l.slug === "quebrada")) throw new Error("odd <= 1.01 não pode entrar");
});

t("buildAnalystInput transforma o que falta em null (lacuna)", () => {
  const i = buildAnalystInput(
    analysisFake({ rates: { home: { xgF: null, xgA: null }, away: { xgF: null, xgA: null } }, fadiga: null, desfalques: null, extras: undefined }),
    ctxFake({ odds: null, arbitro: null, h2h: null, forma: null }),
  );
  eq(i.xg_for_10.casa, null);
  eq(i.descanso.casa_dias, null);
  eq(i.arbitro.cartoes_por_jogo, null);
  eq(i.mercado.linhas, []);
  eq(i.mercado.tem_odd, false);
  eq(i.mercado.fechamento, null);
  eq(i.confronto_direto, null);
  eq(i.desfalques, []);
  eq(i.modelo.cartoes_esperados, null);
});

t("buildAnalystInput filtra fatores vazios", () => {
  const i = buildAnalystInput(analysisFake(), ctxFake());
  eq(i.fatores, ["forma recente pesa mais"]);
});

/* ---------------- relatório ---------------- */

console.log("");
if (falhas.length) {
  console.log(`❌ ${falhas.length} falha(s) em ${falhas.length + ok} teste(s)`);
  for (const f of falhas) console.log(`   · ${f}`);
  process.exit(1);
}
console.log(`✅ analista: ${ok} teste(s) ok`);
