const assert = require("assert");
const { resumoFeitoCedido, METRICAS_FEITO_CEDIDO } = require("./feitoCedido.js");

/* ---------------- catálogo ---------------- */

assert.deepStrictEqual(METRICAS_FEITO_CEDIDO.map((m) => m.id), ["corners", "cards", "shots", "sot"]);
assert.ok(METRICAS_FEITO_CEDIDO.every((m) => m.rotulo));

/* ---------------- escanteios: feito x cedido + vantagem ---------------- */

const casa = [
  { corners: 6, oppCorners: 4 },
  { corners: 8, oppCorners: 2 },
];
const fora = [
  { corners: 3, oppCorners: 7 },
  { corners: 5, oppCorners: 5 },
];
const linhas = resumoFeitoCedido(casa, fora);
assert.strictEqual(linhas.length, 4);

const esc = linhas.find((l) => l.metrica === "corners");
assert.strictEqual(esc.casa.feito, 7); // (6+8)/2
assert.strictEqual(esc.casa.cede, 3); // (4+2)/2
assert.strictEqual(esc.casa.amostra, 2);
assert.strictEqual(esc.fora.feito, 4); // (3+5)/2
assert.strictEqual(esc.fora.cede, 6); // (7+5)/2
// edgeCasa = 7/6 = 1.17 · edgeFora = 4/3 = 1.33 → fora
assert.strictEqual(esc.vantagem, "fora");

/* ---------------- cartões = amarelo + vermelho (dos dois lados) ---------------- */

const cart = resumoFeitoCedido(
  [{ yellow: 2, red: 0, oppYellow: 1, oppRed: 1 }],
  [{ yellow: 1, red: 1, oppYellow: 3, oppRed: 0 }],
).find((l) => l.metrica === "cards");
assert.strictEqual(cart.casa.feito, 2); // 2 + 0
assert.strictEqual(cart.casa.cede, 2); // opp 1 + 1
assert.strictEqual(cart.fora.feito, 2); // 1 + 1
assert.strictEqual(cart.fora.cede, 3); // opp 3 + 0

/* ---------------- finalizações e chutes no gol ---------------- */

const fin = resumoFeitoCedido(
  [{ shots: 12, oppShots: 14 }],
  [{ shots: 9, oppShots: 8 }],
);
const f = fin.find((l) => l.metrica === "shots");
assert.strictEqual(f.casa.feito, 12);
assert.strictEqual(f.casa.cede, 14);
assert.strictEqual(f.fora.feito, 9);
assert.strictEqual(f.fora.cede, 8);

const sg = resumoFeitoCedido(
  [{ sot: 5, oppSot: 3 }],
  [{ sot: 2, oppSot: 6 }],
).find((l) => l.metrica === "sot");
assert.strictEqual(sg.casa.feito, 5);
assert.strictEqual(sg.fora.cede, 6);

/* ---------------- sem dado → null / vantagem indefinida ---------------- */

const vazio = resumoFeitoCedido([], []);
for (const l of vazio) {
  assert.strictEqual(l.casa.feito, null);
  assert.strictEqual(l.casa.cede, null);
  assert.strictEqual(l.fora.feito, null);
  assert.strictEqual(l.vantagem, null);
}
assert.strictEqual(vazio.find((l) => l.metrica === "corners").casa.amostra, 0);

// null-safe
assert.strictEqual(resumoFeitoCedido(null, undefined).length, 4);

console.log("feitoCedido ok");
