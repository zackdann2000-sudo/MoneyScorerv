const assert = require("assert");
const {
  chaveHalves,
  montarLinhaHalves,
  executarComConcorrencia,
} = require("./halvesPlan.js");

/* ---------------- chave primária ---------------- */

assert.strictEqual(chaveHalves("123", "655479"), "espn:123");
assert.strictEqual(chaveHalves("", "655479"), "bz:655479");
assert.strictEqual(chaveHalves(null, "655479"), "bz:655479");
assert.strictEqual(chaveHalves(undefined, undefined), "");
assert.strictEqual(chaveHalves("   ", "  "), "");

/* ---------------- montar linha ---------------- */

const candidato = {
  fixtureId: 42,
  espnId: "123",
  bzzoiroEventId: "655479",
  league: "Brasileirão Série A",
  matchDate: new Date("2026-11-30T20:00:00Z"),
  homeEspnId: "10",
  awayEspnId: "20",
};
const res = {
  firstHalf: {
    home: { corners: 4, cards: 1, shots: 6, sot: 2, offsides: 0, fouls: 5, saves: 1 },
    away: { corners: 2, cards: 0, shots: 3, sot: 1, offsides: 1, fouls: 4, saves: 2 },
  },
  secondHalf: null,
};
const agora = new Date("2026-12-01T00:00:00Z");
const linha = montarLinhaHalves(candidato, res, agora);
assert.strictEqual(linha.id, "espn:123");
assert.strictEqual(linha.espnId, "123");
assert.strictEqual(linha.fixtureId, 42);
assert.strictEqual(linha.bzzoiroEventId, "655479");
assert.strictEqual(linha.league, "Brasileirão Série A");
assert.strictEqual(linha.source, "bzzoiro");
assert.strictEqual(linha.fetchedAt, agora);
assert.strictEqual(linha.firstHalf.home.corners, 4);
assert.strictEqual(linha.secondHalf, null);

// campos vazios/ausentes não viram "undefined" no banco
const linhaVazia = montarLinhaHalves(
  { ...candidato, espnId: "", homeEspnId: "", awayEspnId: "", matchDate: null },
  { firstHalf: null, secondHalf: null },
  agora,
);
assert.strictEqual(linhaVazia.id, "bz:655479");
assert.strictEqual(linhaVazia.homeEspnId, "");
assert.strictEqual(linhaVazia.matchDate, null);
assert.strictEqual(linhaVazia.firstHalf, null);

/* ---------------- concorrência ---------------- */

(async () => {
  // roda todos, respeitando o limite de simultâneos
  const itens = [1, 2, 3, 4, 5, 6, 7];
  let ativos = 0;
  let pico = 0;
  const vistos = [];
  const dorme = (ms) => new Promise((r) => setTimeout(r, ms));

  const rodados = await executarComConcorrencia(itens, 3, async (n) => {
    ativos++;
    pico = Math.max(pico, ativos);
    await dorme(5);
    vistos.push(n);
    ativos--;
  });
  assert.strictEqual(rodados, 7);
  assert.deepStrictEqual([...vistos].sort((a, b) => a - b), itens);
  assert.ok(pico <= 3, `pico de concorrência ${pico} > 3`);
  assert.ok(pico >= 2, "deveria haver paralelismo");

  // deveParar interrompe: só roda o que começou antes de estourar
  let executados = 0;
  const parados = await executarComConcorrencia(
    [1, 2, 3, 4, 5, 6, 7, 8],
    1,
    async () => {
      executados++;
      await dorme(1);
    },
    () => executados >= 3,
  );
  assert.strictEqual(parados, 3);
  assert.strictEqual(executados, 3);

  // lista vazia
  const zero = await executarComConcorrencia([], 3, async () => {
    throw new Error("não deveria rodar");
  });
  assert.strictEqual(zero, 0);

  // erro de um item não rejeita o lote
  const comErro = await executarComConcorrencia([1, 2, 3], 2, async (n) => {
    if (n === 2) throw new Error("boom");
  });
  assert.strictEqual(comErro, 3);

  console.log("✅ halvesPlan: asserções OK");
})().catch((e) => {
  console.error("❌ halvesPlan:", e.message);
  process.exit(1);
});
