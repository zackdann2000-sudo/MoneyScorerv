const assert = require("assert");
const {
  scoreDeFeed,
  normalizarFiltro,
  deValueBet,
  deTipsRadar,
  deBankers,
  aplicarFiltro,
  FILTROS_FEED,
  PISO_MELHOR_DIA,
  TRUST_MIN_CONFIANCA,
} = require("./feedUnificado.js");

/* ---------------- scoreDeFeed (0–99) ---------------- */

assert.strictEqual(scoreDeFeed(1, 50), 99); // prob 1 e EV cheio → teto
assert.strictEqual(scoreDeFeed(0.7, 0), 49); // 99*0.7*0.7 = 48.51 → 49
assert.strictEqual(scoreDeFeed(1, null), 69); // 99*0.7 = 69.3 → 69
assert.strictEqual(scoreDeFeed(null, 10), null);
assert.ok(scoreDeFeed(1, 999) <= 99); // nunca passa do teto

/* ---------------- normalizarFiltro ---------------- */

assert.strictEqual(normalizarFiltro("top_valor"), "top_valor");
assert.strictEqual(normalizarFiltro("lixo"), "melhor_do_dia");
assert.strictEqual(normalizarFiltro(null), "melhor_do_dia");
assert.strictEqual(FILTROS_FEED.length, 4);

/* ---------------- deValueBet ---------------- */

const op = {
  matchId: "1", league: "bra.1", leagueName: "Brasileirão", kickoff: "2026-01-01T20:00:00Z",
  home: { name: "Casa" }, away: { name: "Fora" },
  mercado: "over25", rotulo: "Over 2.5 gols", linha: 2.5, probModelo: 0.72, evPct: 12.3, odd: 2.1, faixa: "valor", trust: 8.5,
};
const vb = deValueBet([op]);
assert.strictEqual(vb.length, 1);
assert.strictEqual(vb[0].origem, "valuebet");
assert.strictEqual(vb[0].jogo, "Casa x Fora");
assert.strictEqual(vb[0].url, "/jogos/1?league=bra.1");
assert.strictEqual(vb[0].score, scoreDeFeed(0.72, 12.3));

/* ---------------- deTipsRadar ---------------- */

const analisados = [
  {
    matchId: "2", league: "eng.1", leagueName: "Premier", kickoff: "2026-01-02T18:00:00Z",
    home: { name: "A" }, away: { name: "B" },
    extras: {
      corners: { probs: [{ line: 8.5, over: 0.78 }, { line: 9.5, over: 0.55 }] },
      cards: { probs: [{ line: 3.5, over: 0.66 }] },
    },
  },
];
const tr = deTipsRadar(analisados);
// 8.5 escanteios (0.78) e 3.5 cartões (0.66) entram; 9.5 (0.55) fica de fora
assert.strictEqual(tr.length, 2);
assert.ok(tr.every((i) => i.origem === "tipsRadar"));
assert.ok(tr.some((i) => i.rotulo === "Escanteios Over 8,5"));
assert.ok(tr.some((i) => i.rotulo === "Cartões Over 3,5"));
assert.ok(!tr.some((i) => i.rotulo.includes("9,5")));

/* ---------------- deBankers ---------------- */

const bk = deBankers([{
  id: 9, matchId: "3", matchDate: "2026-01-03T16:00:00Z", homeName: "X", awayName: "Y",
  leagueName: "LaLiga", rotulo: "Vitória casa", linha: null, odd: 1.8, probModelo: 0.83, evPct: 20, trust: 9.2,
}]);
assert.strictEqual(bk.length, 1);
assert.strictEqual(bk[0].origem, "bankers");
assert.strictEqual(bk[0].url, "/jogos/3");

/* ---------------- filtros ---------------- */

const mixed = [
  { ...vb[0], id: "a", prob: 0.72, ev: 12, trust: 8.5, score: 79 },
  { ...vb[0], id: "b", prob: 0.9, ev: 5, trust: 6, score: 70 },
  { ...vb[0], id: "c", prob: 0.6, ev: 40, trust: 9, score: 60 },
];

// melhor_do_dia: prob ≥ 0.7 e EV ≥ 0 (ou null); ordena por prob
const melhor = aplicarFiltro(mixed, "melhor_do_dia");
assert.deepStrictEqual(melhor.map((i) => i.id), ["b", "a"]); // c tem prob 0.6 → fora
assert.ok(melhor.every((i) => i.prob >= PISO_MELHOR_DIA));

// top_confianca: trust ≥ 8; ordena por trust desc
const conf = aplicarFiltro(mixed, "top_confianca");
assert.deepStrictEqual(conf.map((i) => i.id), ["c", "a"]);
assert.ok(conf.every((i) => i.trust >= TRUST_MIN_CONFIANCA));

// top_valor: EV > 0; ordena por EV desc
const valor = aplicarFiltro(mixed, "top_valor");
assert.deepStrictEqual(valor.map((i) => i.id), ["c", "a", "b"]);

// top_score: ordena por score desc
const score = aplicarFiltro(mixed, "top_score");
assert.deepStrictEqual(score.map((i) => i.id), ["a", "b", "c"]);

console.log("feedUnificado ok");
