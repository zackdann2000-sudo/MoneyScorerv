/**
 * Testes de `src/lib/danielTipsScore.ts` — o Matchup Engine (Daniel Tips Score).
 *
 *   ./scripts/unit-tests.sh daniel
 *
 * O que estes testes protegem (as regras de ouro, não a estética):
 *   1. histórico < 5 jogos → mercado NÃO aparece;
 *   2. ausente (null) não vira zero;
 *   3. a linha escolhida é a mais alta que ainda bate o piso de acerto;
 *   4. H2H confirma mercado de gol e nunca mexe no percentual.
 */
const assert = require("node:assert/strict");
const D = require("./danielTipsScore.js");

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

/** Jogo sintético: só os campos que este motor lê. */
const jogo = (o = {}) => ({
  id: "x",
  date: "2026-01-01",
  league: "bra.1",
  home: true,
  opp: { id: "1", name: "Adversário", short: "ADV", logo: "" },
  gf: 0,
  ga: 0,
  res: "E",
  htGf: 0,
  htGa: 0,
  /* Base ZERADA de propósito: nenhuma métrica bate a menor linha da escada,
     então cada teste isola só a métrica que ele preenche. */
  corners: 0,
  fouls: 0,
  yellow: 0,
  red: 0,
  offsides: 0,
  sot: 0,
  shots: 0,
  poss: 50,
  xgEst: 0,
  oppCorners: 0,
  oppSot: 0,
  oppFouls: 0,
  oppYellow: 0,
  oppRed: 0,
  oppOffsides: 0,
  oppXgEst: 0,
  events: [],
  ...o,
});

/** Lista de n jogos com o mesmo valor em uma métrica. */
const serie = (n, campo, valor) => Array.from({ length: n }, () => jogo({ [campo]: valor }));

/* ----------------------------- regra de ouro ----------------------------- */

test("histórico com menos de 5 jogos não gera candidato", () => {
  const curto = serie(4, "corners", 9);
  assert.deepEqual(D.candidatosDoTime(curto, "casa"), []);
  const r = D.danielTipsScore({ casa: curto, fora: curto });
  assert.equal(r.top, null);
});

test("exatamente 5 jogos já sustenta (piso, não folga)", () => {
  const cinco = serie(5, "corners", 9);
  const cands = D.candidatosDoTime(cinco, "casa");
  assert.ok(cands.length > 0, "5 jogos deveriam gerar candidatos");
  assert.ok(cands.every((c) => c.amostra === 5));
});

test("null não vira zero: método só com ausentes some", () => {
  const semCartao = serie(10, "yellow", null);
  const cands = D.candidatosDoTime(semCartao, "casa").filter((c) => c.metrica === "cartoes");
  assert.equal(cands.length, 0);
});

test("amostra parcial conta só os jogos COM dado", () => {
  const misto = [...serie(6, "sot", 5), ...serie(4, "sot", null)];
  const c = D.candidatosDoTime(misto, "casa").find((x) => x.metrica === "chutesNoGol");
  assert.ok(c);
  assert.equal(c.amostra, 6);
  assert.equal(c.acertos, 6);
});

/* ------------------------------- a escada -------------------------------- */

test("escolhe a linha MAIS ALTA que ainda bate o piso", () => {
  // 10 jogos de 6 escanteios: passa 3.5, 4.5 e 5.5; não passa 6.5.
  const c = D.candidatosDoTime(serie(10, "corners", 6), "casa").find((x) => x.metrica === "escanteios");
  assert.ok(c);
  assert.equal(c.linha, 5.5);
  assert.equal(c.acertos, 10);
  assert.equal(c.pct, 100);
});

test("sem linha viável no piso, a métrica fica fora", () => {
  // 8 escanteios e 2 de zero: 80% passa 3.5/4.5/5.5, mas 7.5 não (8/10 = 80%… passa)
  // usamos 7 jogos de 2 e 3 de 0 → 70% em 3.5? não: 2 > 3.5 é falso.
  const vals = [...serie(7, "corners", 2), ...serie(3, "corners", 0)];
  assert.equal(D.melhorLinha(vals.map((g) => g.corners), "escanteios"), null);
});

test("a linha reportada não é inflada: 3 de 10 acima de 6.5 não passa", () => {
  const vals = [...serie(3, "corners", 9), ...serie(7, "corners", 4)];
  const m = D.melhorLinha(vals.map((g) => g.corners), "escanteios");
  assert.ok(m);
  assert.equal(m.linha, 3.5); // 10/10 acima de 3.5; 6.5 só 3/10
  assert.equal(m.acertos, 10);
});

test("mercado de jogo exige amostra mínima dos DOIS lados", () => {
  const casa = serie(10, "corners", 6);
  const fora = serie(2, "corners", 6);
  const jogo = D.candidatosDoJogo(casa, fora, 10).filter((c) => c.metrica === "escanteios");
  assert.equal(jogo.length, 0);
});

test("mercado de jogo soma os dois lados e usa escada própria", () => {
  const casa = Array.from({ length: 10 }, () => jogo({ corners: 6, oppCorners: 5 })); // 11 por jogo
  const fora = Array.from({ length: 10 }, () => jogo({ corners: 5, oppCorners: 5 })); // 10 por jogo
  const cand = D.candidatosDoJogo(casa, fora, 10).find(
    (c) => c.metrica === "escanteios" && c.escopo === "jogo",
  );
  assert.ok(cand);
  assert.equal(cand.media, 10.5); // casa 11 e fora 10 na mesma amostra
  assert.equal(cand.amostra, 20);
  assert.ok(cand.linha >= 7.5); // escada do jogo, não a do time
});

/* --------------------------------- H2H ---------------------------------- */

test("H2H confirma gol e NÃO altera o percentual", () => {
  const casa = serie(10, "gf", 2);
  const h2h = Array.from({ length: 5 }, () => ({ homeScore: 2, awayScore: 1 }));
  const r = D.danielTipsScore({ casa, fora: serie(10, "gf", 2), h2h });
  const gols = [r.top, ...r.alternativas].filter((c) => c && c.metrica === "gols");
  const comH2H = gols.find((c) => c && c.h2h);
  assert.ok(comH2H, "deveria existir candidato de gol com confirmação");
  assert.equal(comH2H.h2h.amostra, 5);
  assert.equal(comH2H.h2h.acertos, 5); // 3 gols por jogo > 2.5 (e > 3.5 não, mas a linha é a dele)
});

test("H2H curto (< 5) não confirma nada", () => {
  const h2h = Array.from({ length: 3 }, () => ({ homeScore: 1, awayScore: 1 }));
  const r = D.danielTipsScore({ casa: serie(10, "gf", 2), fora: serie(10, "gf", 2), h2h });
  const gols = [r.top, ...r.alternativas].filter((c) => c && c.metrica === "gols");
  assert.ok(gols.every((c) => !c.h2h));
});

/* ------------------------------- o veredito ------------------------------ */

test("top 1 é o melhor acerto e vem com média, amostra e rótulo", () => {
  const casa = [...serie(9, "yellow", 3), ...serie(1, "yellow", 1)];
  const r = D.danielTipsScore({ casa, fora: [] });
  assert.ok(r.top);
  assert.equal(r.top.metrica, "cartoes");
  assert.equal(r.top.acertos, 9);
  assert.equal(r.top.amostra, 10);
  assert.equal(r.top.pct, 90);
  assert.equal(r.top.rotulo, "Cartões amarelos");
  assert.equal(r.top.direcao, "over");
  assert.equal(r.top.serie.length, 10);
});

test("top é o maior acerto entre casa, fora e jogo", () => {
  const casa = serie(10, "corners", 4); // 100% em 3.5
  const fora = [...serie(8, "sot", 4), ...serie(2, "sot", 0)]; // 80% em 3.5
  const r = D.danielTipsScore({ casa, fora });
  const todos = [r.top, ...r.alternativas].filter(Boolean);
  const maior = Math.max(...todos.map((c) => c.pct));
  assert.equal(r.top.pct, maior);
});

test("empate de acerto desempata por amostra e depois por linha", () => {
  const a = { pct: 90, amostra: 10, linha: 4.5 };
  const b = { pct: 90, amostra: 10, linha: 5.5 };
  const c = { pct: 90, amostra: 8, linha: 9.5 };
  const arr = [c, b, a].sort(D.ordenar);
  assert.equal(arr[0], b);
});

test("sem candidato, top é null e as métricas ficam em semAmostra", () => {
  const r = D.danielTipsScore({ casa: [], fora: [] });
  assert.equal(r.top, null);
  assert.deepEqual(r.alternativas, []);
  assert.equal(r.semAmostra.length, 6);
  assert.equal(r.amostra.casa, 0);
});

test("melhorApostaDoTime devolve a melhor do time (formato do Raio-X)", () => {
  const jogos = [...serie(8, "fouls", 13), ...serie(2, "fouls", 8)];
  const b = D.melhorApostaDoTime(jogos);
  assert.ok(b);
  assert.equal(b.metrica, "faltas");
  assert.equal(b.acertos, 8);
  assert.equal(b.amostra, 10);
  assert.equal(b.pct, 80);
  // o Raio-X mostra o IC no tooltip ⓘ — ele precisa vir do motor, não da UI
  assert.ok(b.ic);
  assert.equal(b.ic.low, 49); // 8/10 → 0.490
  assert.equal(b.ic.high, 94); // 0.943
});

test("melhorApostaDoTime é null com histórico curto", () => {
  assert.equal(D.melhorApostaDoTime(serie(4, "fouls", 13)), null);
});

test("melhorApostaDoTime carrega o escopo do lado (casa/fora)", () => {
  const jogos = [...serie(8, "fouls", 13), ...serie(2, "fouls", 8)];
  // o mesmo número, mas o rótulo diz de quem é: casa (padrão) e fora.
  assert.equal(D.melhorApostaDoTime(jogos).rotulo, "Faltas cometidas");
  const fora = D.melhorApostaDoTime(jogos, 10, "fora");
  assert.ok(fora);
  assert.equal(fora.pct, 80, "o escopo não muda a conta, só o lado");
});

/* ----------------------------- credibilidade ----------------------------- */

test("IC de Wilson acompanha o percentual (9/10 não é 90% cravado)", () => {
  const W = require("./wilson.js");
  const ic = W.wilsonPct(9, 10);
  assert.ok(ic);
  assert.equal(ic.low, 60); // 0.596
  assert.equal(ic.high, 98); // 0.982
  assert.equal(W.wilsonPct(0, 0), null);
});

test("candidato carrega o IC calculado da própria amostra", () => {
  const casa = [...serie(9, "yellow", 3), ...serie(1, "yellow", 1)];
  const r = D.danielTipsScore({ casa, fora: [] });
  assert.ok(r.top.ic);
  assert.equal(r.top.ic.low, 60);
  assert.equal(r.top.ic.high, 98);
  assert.ok(r.top.ic.low < r.top.pct && r.top.ic.high > r.top.pct);
});

/* ---------------------------- transparência ------------------------------ */

test("candidato expõe TODAS as linhas da escada (antídoto do cherry-picking)", () => {
  const vals = [...serie(3, "corners", 9), ...serie(7, "corners", 4)];
  const c = D.candidatosDoTime(vals, "casa").find((x) => x.metrica === "escanteios");
  assert.ok(c);
  assert.equal(c.linhas.length, 5); // escada de escanteios tem 5 degraus
  assert.deepEqual(
    c.linhas.map((l) => l.linha),
    [3.5, 4.5, 5.5, 6.5, 7.5],
  );
  // a escolhida é a mais alta que passa; as acima dela aparecem como "baixo"
  const escolhida = c.linhas.find((l) => l.linha === c.linha);
  assert.ok(escolhida.passa);
  assert.ok(c.linhas.filter((l) => l.linha > c.linha).every((l) => !l.passa));
});

test("avaliarLinhas devolve vazio com amostra curta (não inventa linha)", () => {
  assert.deepEqual(D.avaliarLinhas([5, 5, 5, 5], "escanteios"), []);
});

console.log(`\n${ok} verificação(ões) passaram`);
