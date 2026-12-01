/**
 * Testes de `src/lib/frequencia.ts` — a conta compartilhada por tendências,
 * screener e motor de oportunidades, e o selo "9/10" do card da lista.
 *
 *   ./scripts/unit-tests.sh frequencia
 */
const assert = require("node:assert/strict");
const F = require("./frequencia.js");

let ok = 0;
const test = (nome, fn) => {
  try {
    fn();
    ok += 1;
    console.log(`  ✓ ${nome}`);
  } catch (e) {
    console.error(`  ✗ ${nome}`);
    console.error(`    ${e.message}`);
    process.exitCode = 1;
  }
};

/* ------------------------------- a conta ------------------------------- */

test("conta só os jogos COM dado (null não vira zero)", () => {
  const f = F.calcularFrequencia([3, 5, null, 7, undefined, 2], 4.5);
  assert.equal(f.n, 4);
  assert.equal(f.hit, 2); // 5 e 7 passaram
  assert.deepEqual(f.serie, [0, 1, 1, 0]); // ordem preservada (antigo → recente)
  assert.equal(f.pct, 50);
});

test("under inverte a comparação", () => {
  const f = F.calcularFrequencia([3, 5, 7], 4.5, "under");
  assert.equal(f.hit, 1); // só o 3
  assert.equal(f.pct, 33);
});

test("amostra abaixo do piso → pct null (nunca 0%)", () => {
  const f = F.calcularFrequencia([9, 9], 4.5);
  assert.equal(f.n, 2);
  assert.equal(f.pct, null);
});

test("tudo null → n 0 e pct null", () => {
  const f = F.calcularFrequencia([null, null, null], 1.5);
  assert.equal(f.n, 0);
  assert.equal(f.hit, 0);
  assert.equal(f.pct, null);
});

test("minAmostra 1 publica pct cru (o motor de oportunidades depende disso)", () => {
  const f = F.calcularFrequencia([9, 9], 4.5, "over", { minAmostra: 1 });
  assert.equal(f.pct, 100);
});

test("NaN e Infinity são dado ausente, não valor", () => {
  const f = F.calcularFrequencia([3, Number.NaN, Number.POSITIVE_INFINITY, 6], 4.5);
  assert.equal(f.n, 2);
  assert.equal(f.hit, 1);
});

test("cronologico ordena do mais antigo ao mais recente", () => {
  const jogos = [{ date: "2026-03-02" }, { date: "2026-01-01" }, { date: "2026-02-01" }];
  assert.deepEqual(F.cronologico(jogos).map((j) => j.date), ["2026-01-01", "2026-02-01", "2026-03-02"]);
});

/* ---------------------------- selo do card ----------------------------- */

/** Histórico mínimo: `res` é do ponto de vista do time. */
const jogo = (o = {}) => ({
  id: "x", date: "2026-01-01", league: "ita.1", home: true,
  opp: { id: "", name: "", short: "", logo: "" },
  gf: 1, ga: 1, res: "E", htGf: null, htGa: null,
  corners: 5, fouls: 10, yellow: 2, red: 0, offsides: 1,
  sot: 4, shots: 12, poss: 50, xgEst: 1,
  oppCorners: 5, oppSot: 4, oppFouls: 10, oppYellow: 2, oppRed: 0, oppOffsides: 1, oppXgEst: 1,
  events: [],
  ...o,
});

const serie = (n, fn) =>
  Array.from({ length: n }, (_, i) => jogo({ date: `2026-01-${String(i + 1).padStart(2, "0")}`, ...fn(i) }));

test("1X2 Casa: conta vitórias do histórico", () => {
  const hist = serie(10, (i) => ({ res: i < 7 ? "V" : i < 9 ? "E" : "D" }));
  const f = F.frequenciaDoPick(hist, "1X2", "Home");
  assert.equal(f.n, 10);
  assert.equal(f.hit, 7);
  assert.equal(f.rotulo, "vence");
});

test("1X2 Empate: conta empates", () => {
  const hist = serie(10, (i) => ({ res: i < 3 ? "E" : "V" }));
  const f = F.frequenciaDoPick(hist, "1X2", "Draw");
  assert.equal(f.hit, 3);
  assert.equal(f.rotulo, "empate");
});

test("Over 2.5 soma os gols dos dois lados", () => {
  const hist = serie(10, (i) => ({ gf: i < 8 ? 2 : 0, ga: i < 8 ? 1 : 0 }));
  const f = F.frequenciaDoPick(hist, "Over/Under", "Over 2.5");
  assert.equal(f.hit, 8);
  assert.equal(f.rotulo, "+2,5");
});

test("Under 1.5 rotula com menos", () => {
  const hist = serie(10, (i) => ({ gf: i < 6 ? 0 : 3, ga: 0 }));
  const f = F.frequenciaDoPick(hist, "Over/Under", "Under 1.5");
  assert.equal(f.hit, 6);
  assert.equal(f.rotulo, "−1,5");
});

test("BTTS conta jogos em que os dois marcaram", () => {
  const hist = serie(10, (i) => (i < 6 ? { gf: 2, ga: 1 } : { gf: 2, ga: 0 }));
  assert.equal(F.frequenciaDoPick(hist, "BTTS", "Yes").hit, 6);
  assert.equal(F.frequenciaDoPick(hist, "BTTS", "No").hit, 4);
});

test("Escanteios usa o total do jogo (time + adversário)", () => {
  const hist = serie(10, (i) => ({ corners: i < 7 ? 6 : 3, oppCorners: 4 }));
  const f = F.frequenciaDoPick(hist, "Corners", "Over 8.5");
  assert.equal(f.hit, 7);
  assert.equal(f.rotulo, "cantos");
});

test("Cartões conta amarelo + vermelho dos dois lados", () => {
  const hist = serie(10, (i) => ({ yellow: i < 5 ? 2 : 1, red: 1, oppYellow: 1, oppRed: 0 }));
  // i<5 → 2+1+1+0 = 4 ; resto → 1+1+1+0 = 3
  assert.equal(F.frequenciaDoPick(hist, "Cards", "Over 3.5").hit, 5);
});

test("mercado sem resposta no histórico → null (sem selo inventado)", () => {
  const hist = serie(10, () => ({}));
  assert.equal(F.frequenciaDoPick(hist, "HT/FT", "Home/Away"), null);
  assert.equal(F.frequenciaDoPick(hist, "Over/Under", "linha solta"), null);
});

test("abaixo do piso do selo (5) → null", () => {
  const hist = serie(4, () => ({ res: "V" }));
  assert.equal(F.frequenciaDoPick(hist, "1X2", "Home"), null);
});

test("janela do selo usa os 10 mais recentes", () => {
  /* 15 jogos, os 5 mais antigos todos verde e os 10 recentes todos vermelho. */
  const antigos = serie(5, (i) => ({ date: `2026-01-0${i + 1}`, res: "V" }));
  const recentes = serie(10, (i) => ({ date: `2026-02-${String(i + 10).padStart(2, "0")}`, res: "D" }));
  const f = F.frequenciaDoPick([...antigos, ...recentes], "1X2", "Home");
  assert.equal(f.n, 10);
  assert.equal(f.hit, 0);
});

console.log(`\n${ok} asserção(ões) verde(s) em frequencia`);
