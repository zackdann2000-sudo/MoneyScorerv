const assert = require("assert");
const {
  extrairLideres,
  tagsDoJogador,
  ROTULO_CATEGORIA_LIGA,
  ALCANCE_TAG_LIGA,
} = require("./ligaLeaders.js");

/* ------------------------------------------------------------------ */
/* Payload ausente → nenhuma tag, nada inventado                       */
/* ------------------------------------------------------------------ */
assert.deepStrictEqual(extrairLideres(null).categorias, []);
assert.deepStrictEqual(extrairLideres([]).categorias, []);
assert.deepStrictEqual(extrairLideres({}).categorias, []);
assert.deepStrictEqual(tagsDoJogador(null, { id: "1", nome: "X" }), []);
assert.deepStrictEqual(tagsDoJogador(extrairLideres([]), { id: "1", nome: "X" }), []);

/* ------------------------------------------------------------------ */
/* Payload no formato da ESPN                                          */
/* ------------------------------------------------------------------ */
const stats = [
  {
    name: "goalsLeaders",
    displayName: "Goals",
    leaders: [
      { athlete: { id: "10", displayName: "Artilheiro Um" }, value: 18, displayValue: "18" },
      { athlete: { id: "11", displayName: "Segundo Dois" }, value: 15, displayValue: "15" },
      { athlete: { id: "12", displayName: "Terceiro Três" }, value: 12, displayValue: "12" },
      { athlete: { id: "13", displayName: "Quarto Quatro" }, value: 9, displayValue: "9" },
    ],
  },
  {
    name: "assistsLeaders",
    displayName: "Assists",
    leaders: [{ athlete: { id: "20", displayName: "Garçom" }, value: 11, displayValue: "11" }],
  },
  {
    name: "shotsLeaders",
    leaders: [{ athlete: { id: "10", displayName: "Artilheiro Um" }, value: 70, displayValue: "70" }],
  },
  { name: "savesLeaders", leaders: [] },
];

const l = extrairLideres(stats);
assert.deepStrictEqual(l.categorias.sort(), ["assists", "goals", "shots"]);
assert.strictEqual(ALCANCE_TAG_LIGA, 3);

// Só o top 3 entra como tag — o 4º fica de fora
assert.deepStrictEqual(l.porId["10"].map((t) => t.categoria).sort(), ["goals", "shots"]);
assert.ok(!l.porId["13"], "4º colocado não recebe tag");
assert.strictEqual(l.porId["11"][0].posicao, 2);

/* ------------------------------------------------------------------ */
/* Tags prontas para a tela                                            */
/* ------------------------------------------------------------------ */
assert.deepStrictEqual(tagsDoJogador(l, { id: "10", nome: "Artilheiro Um" }), [
  "Artilheiro da Liga",
  ROTULO_CATEGORIA_LIGA.shots,
]);
assert.deepStrictEqual(tagsDoJogador(l, { id: "11", nome: "Segundo Dois" }), [
  `${ROTULO_CATEGORIA_LIGA.goals} (2º)`,
]);
assert.deepStrictEqual(tagsDoJogador(l, { id: "99", nome: "Ninguém" }), []);

/* ------------------------------------------------------------------ */
/* Sem id, cai para o nome normalizado (cruza outra fonte)             */
/* ------------------------------------------------------------------ */
assert.deepStrictEqual(tagsDoJogador(l, { id: null, nome: "artilheiro um" }), [
  "Artilheiro da Liga",
  ROTULO_CATEGORIA_LIGA.shots,
]);
// acento e caixa não atrapalham
assert.deepStrictEqual(tagsDoJogador(l, { id: "zzz", nome: "GARCOM" }), [ROTULO_CATEGORIA_LIGA.assists]);

/* ------------------------------------------------------------------ */
/* Valor em displayValue (string) também é lido                        */
/* ------------------------------------------------------------------ */
const l2 = extrairLideres([
  { name: "yellowCardsLeaders", leaders: [{ athlete: { id: "7", displayName: "Durão" }, displayValue: "9" }] },
]);
assert.strictEqual(l2.porId["7"][0].valor, 9);

/* ------------------------------------------------------------------ */
/* Atleta sem id e sem nome não quebra nem vira tag fantasma           */
/* ------------------------------------------------------------------ */
const l3 = extrairLideres([{ name: "goalsLeaders", leaders: [{ value: 5 }] }]);
assert.deepStrictEqual(l3.categorias, []);
assert.deepStrictEqual(Object.keys(l3.porId), []);

/* ------------------------------------------------------------------ */
/* alcance menor reduz as tags                                        */
/* ------------------------------------------------------------------ */
const l4 = extrairLideres(stats, { alcance: 1 });
assert.ok(!l4.porId["11"], "com alcance 1 só o líder recebe tag");

console.log("ligaLeaders: ok");
