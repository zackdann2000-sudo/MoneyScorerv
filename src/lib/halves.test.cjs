const assert = require("assert");
const {
  METRICAS_HALVES,
  somaCartoes,
  extrairLadoMetrics,
  extrairHalves,
  extrairHalvesDoStats,
  metricasPorLado,
} = require("./halves.js");

/* ---------------- catálogo ---------------- */

assert.deepStrictEqual(
  METRICAS_HALVES.map((m) => m.id),
  ["corners", "cards", "shots", "sot", "offsides", "fouls", "saves"],
);
assert.ok(METRICAS_HALVES.every((m) => m.rotulo && m.chave));

/* ---------------- cartões: não inventar ---------------- */

assert.strictEqual(somaCartoes(2, 0), 2);
assert.strictEqual(somaCartoes("1", "2"), 3);
// faltando o vermelho (ou amarelo) → total desconhecido, nunca o amarelo "puro"
assert.strictEqual(somaCartoes(1, null), null);
assert.strictEqual(somaCartoes(null, 0), null);
assert.strictEqual(somaCartoes(undefined, undefined), null);

/* ---------------- sucesso: lado completo ---------------- */

const homeCheio = {
  corner_kicks: 5,
  yellow_cards: 2,
  red_cards: 0,
  total_shots: 9,
  shots_on_target: 4,
  offsides: 1,
  fouls: 7,
  total_saves: 3,
};
const lado = extrairLadoMetrics(homeCheio);
assert.deepStrictEqual(lado, {
  corners: 5,
  cards: 2,
  shots: 9,
  sot: 4,
  offsides: 1,
  fouls: 7,
  saves: 3,
});

/* ---------------- parcial: campo ausente vira null, não zero ---------------- */

const parcial = extrairLadoMetrics({
  corner_kicks: 3,
  yellow_cards: 1,
  // red_cards ausente → cards desconhecido
  total_shots: 4,
});
assert.strictEqual(parcial.corners, 3);
assert.strictEqual(parcial.cards, null); // sem vermelho, não soma
assert.strictEqual(parcial.shots, 4);
assert.strictEqual(parcial.sot, null);
assert.strictEqual(parcial.offsides, null);
assert.strictEqual(parcial.saves, null);

/* ---------------- dados nulos / inválidos ---------------- */

assert.strictEqual(extrairLadoMetrics(null), null);
assert.strictEqual(extrairLadoMetrics(undefined), null);
assert.strictEqual(extrairLadoMetrics("x"), null);
assert.strictEqual(extrairLadoMetrics({}), null); // tudo nulo
assert.strictEqual(extrairLadoMetrics({ corner_kicks: "abc" }), null); // texto não é número

/* ---------------- tempo inteiro ---------------- */

const firstHalf = extrairHalves({ home: homeCheio, away: { corner_kicks: 2, yellow_cards: 1, red_cards: 0 } });
assert.ok(firstHalf);
assert.strictEqual(firstHalf.home.corners, 5);
assert.strictEqual(firstHalf.away.corners, 2);

// um lado ausente → tempo não serve
assert.strictEqual(extrairHalves({ home: homeCheio }), null);
assert.strictEqual(extrairHalves({}), null);

/* ---------------- stats cru do fornecedor ---------------- */

const stats = {
  home: { corner_kicks: 10 }, // partida inteira — ignorado aqui
  away: { corner_kicks: 8 },
  first_half: { home: { corner_kicks: 4, yellow_cards: 1, red_cards: 0 }, away: { corner_kicks: 3, yellow_cards: 0, red_cards: 0 } },
  second_half: { home: { corner_kicks: 6 }, away: { corner_kicks: 5 } },
};
const { firstHalf: fh, secondHalf: sh } = extrairHalvesDoStats(stats);
assert.strictEqual(fh.home.corners, 4);
assert.strictEqual(fh.away.cards, 0);
assert.strictEqual(sh.home.corners, 6);
assert.strictEqual(sh.away.corners, 5);

// só 2º tempo publicado → 1º fica null, 2º vem
const soSegundo = extrairHalvesDoStats({ second_half: { home: { total_shots: 5 }, away: { total_shots: 2 } } });
assert.strictEqual(soSegundo.firstHalf, null);
assert.strictEqual(soSegundo.secondHalf.home.shots, 5);

// nada publicado
const vazio = extrairHalvesDoStats({});
assert.deepStrictEqual(vazio, { firstHalf: null, secondHalf: null });
assert.deepStrictEqual(extrairHalvesDoStats(null), { firstHalf: null, secondHalf: null });

/* ---------------- ponto de vista do time ---------------- */

assert.deepStrictEqual(metricasPorLado(firstHalf, "casa"), firstHalf.home);
assert.deepStrictEqual(metricasPorLado(firstHalf, "fora"), firstHalf.away);

console.log("✅ halves: asserções OK");
