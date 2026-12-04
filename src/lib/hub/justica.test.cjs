/**
 * Testes de `src/lib/hub/justica.ts` — a tabela de justiça (xPts / xGDiff).
 *
 *   ./scripts/unit-tests.sh justica
 *
 * O que precisa ficar travado aqui:
 *  - a grade 1X2 do jogo fecha em 1 e o par de xPts respeita 3 − P(empate);
 *  - λ maior aumenta o xPts do lado (monotonicidade);
 *  - pontos oficiais mandam no `pontos`, e Δ = xPoints − pontos;
 *  - xG NÃO é inventado: cobertura conta só jogo com xG dos DOIS lados;
 *  - nada vira NaN/Infinity com amostra curta.
 */
const assert = require("node:assert/strict");
const { tabelaJustica, pontosEsperadosDoJogo } = require("./justica.js");

let ok = 0;
const test = (nome, fn) => {
  try {
    fn();
    ok += 1;
    console.log(`  ✓ ${nome}`);
  } catch (e) {
    console.error(`  ✗ ${nome}`);
    throw e;
  }
};

const perto = (a, b, eps = 1e-6) => {
  if (!(Math.abs(a - b) <= eps)) throw new Error(`${a} ≠ ${b} (eps ${eps})`);
  if (!Number.isFinite(a)) throw new Error(`valor não finito: ${a}`);
};

test("grade 1X2 fecha em 1 e xPts dos dois lados = 3 − P(empate)", () => {
  for (const [lh, la] of [
    [1.4, 1.1],
    [0.6, 2.3],
    [2.5, 2.5],
    [0.2, 0.2],
  ]) {
    const r = pontosEsperadosDoJogo(lh, la);
    perto(r.pH + r.pD + r.pA, 1, 1e-9);
    perto(r.xpHome + r.xpAway, 3 - r.pD, 1e-9);
    assert.ok(r.pH >= 0 && r.pD >= 0 && r.pA >= 0);
  }
});

test("λ maior no mandante aumenta o xPts do mandante e derruba o do visitante", () => {
  const baixo = pontosEsperadosDoJogo(0.8, 1.4);
  const alto = pontosEsperadosDoJogo(2.4, 1.4);
  assert.ok(alto.xpHome > baixo.xpHome);
  assert.ok(alto.xpAway < baixo.xpAway);
});

test("sem jogos a tabela é vazia (nunca zeros se passando por classificação)", () => {
  const t = tabelaJustica({ jogos: [], times: [{ teamId: 1, teamName: "A" }], leagueGoalAvg: 2.65 });
  assert.deepEqual(t.linhas, []);
  assert.equal(t.jogos, 0);
  assert.equal(t.coberturaXg, 0);
});

test("pontos oficiais mandam no P e Δ = xPoints − pontos", () => {
  /* Mini-liga de 3 times, todos os jogos 1-0 para o mandante. */
  const jogos = [
    { id: 1, homeTeamId: 1, awayTeamId: 2, homeGoals: 1, awayGoals: 0 },
    { id: 2, homeTeamId: 2, awayTeamId: 3, homeGoals: 1, awayGoals: 0 },
    { id: 3, homeTeamId: 3, awayTeamId: 1, homeGoals: 1, awayGoals: 0 },
    { id: 4, homeTeamId: 1, awayTeamId: 3, homeGoals: 1, awayGoals: 0 },
    { id: 5, homeTeamId: 2, awayTeamId: 1, homeGoals: 1, awayGoals: 0 },
    { id: 6, homeTeamId: 3, awayTeamId: 2, homeGoals: 1, awayGoals: 0 },
  ];
  const times = [
    { teamId: 1, teamName: "A", pontos: 6 },
    { teamId: 2, teamName: "B", pontos: 6 },
    { teamId: 3, teamName: "C", pontos: 6 },
  ];
  const t = tabelaJustica({ jogos, times, leagueGoalAvg: 2 });
  assert.equal(t.linhas.length, 3);
  for (const l of t.linhas) {
    assert.equal(l.jogos, 4, `${l.teamName} jogou 4 vezes`);
    assert.equal(l.pontos, 6, "pontos oficiais entram sem alteração");
    perto(l.xPointsDiff, l.xPoints - l.pontos, 0.011);
    assert.ok(Number.isFinite(l.xPoints) && Number.isFinite(l.xgFor) && Number.isFinite(l.xgAgainst));
    assert.ok(l.xPoints > 0 && l.xgFor > 0 && l.xgAgainst > 0);
    perto(l.xgDiff, l.xgFor - l.xgAgainst, 0.011);
  }
  /* Ordem é por xPts (a mini-liga é simétrica, então todos empatam em ~xPts). */
  const xs = t.linhas.map((l) => l.xPoints);
  assert.deepEqual(xs, [...xs].sort((a, b) => b - a));
});

test("sem pontos oficiais, P é somado dos próprios jogos", () => {
  const jogos = [
    { id: 1, homeTeamId: 1, awayTeamId: 2, homeGoals: 2, awayGoals: 0 },
    { id: 2, homeTeamId: 2, awayTeamId: 1, homeGoals: 1, awayGoals: 1 },
    { id: 3, homeTeamId: 1, awayTeamId: 2, homeGoals: 3, awayGoals: 1 },
    { id: 4, homeTeamId: 2, awayTeamId: 1, homeGoals: 0, awayGoals: 2 },
  ];
  const t = tabelaJustica({ jogos, times: [{ teamId: 1, teamName: "A" }, { teamId: 2, teamName: "B" }], leagueGoalAvg: 3 });
  const a = t.linhas.find((l) => l.teamId === 1);
  const b = t.linhas.find((l) => l.teamId === 2);
  assert.equal(a.pontos, 10); /* 3 vitórias + 1 empate */
  assert.equal(b.pontos, 1);
  assert.equal(a.position, 1);
  assert.ok(a.xPoints > b.xPoints, "quem produz mais tem mais xPts");
});

test("xG só conta quando os DOIS lados têm número (nunca inventa)", () => {
  const base = [
    { id: 1, homeTeamId: 1, awayTeamId: 2, homeGoals: 2, awayGoals: 1, xgHome: 1.8, xgAway: 0.9 },
    { id: 2, homeTeamId: 2, awayTeamId: 1, homeGoals: 1, awayGoals: 1, xgHome: null, xgAway: null },
    { id: 3, homeTeamId: 1, awayTeamId: 2, homeGoals: 1, awayGoals: 2, xgHome: 1.2, xgAway: null },
    { id: 4, homeTeamId: 2, awayTeamId: 1, homeGoals: 0, awayGoals: 2, xgHome: 0.4, xgAway: 1.9 },
  ];
  const t = tabelaJustica({ jogos: base, times: [{ teamId: 1, teamName: "A" }, { teamId: 2, teamName: "B" }], leagueGoalAvg: 2.8 });
  /* Jogo 1 e jogo 4 têm xG dos dois lados → 2 de 4. */
  perto(t.coberturaXg, 0.5, 1e-9);
  for (const l of t.linhas) perto(l.coberturaXg, 0.5, 1e-9);
});

test("jogo de time fora da lista é ignorado (sem linha órfã)", () => {
  const t = tabelaJustica({
    jogos: [{ id: 1, homeTeamId: 1, awayTeamId: 99, homeGoals: 1, awayGoals: 0 }],
    times: [{ teamId: 1, teamName: "A" }],
    leagueGoalAvg: 2.6,
  });
  assert.deepEqual(t.linhas, []);
  assert.equal(t.jogos, 0);
});

test("liga sem amostra mínima usa média neutra e marca leagueFallback", () => {
  const jogos = [{ id: 1, homeTeamId: 1, awayTeamId: 2, homeGoals: 1, awayGoals: 0 }];
  const t = tabelaJustica({ jogos, times: [{ teamId: 1, teamName: "A" }, { teamId: 2, teamName: "B" }], leagueGoalAvg: null });
  assert.equal(t.leagueFallback, true);
  assert.ok(t.leagueGoalAvg > 0);
  /* Com 1 jogo só, o recorte fora da amostra fica vazio e o jogo não entra:
     publicar isso seria a média da liga vestida de força do time. */
  assert.equal(t.jogos, 0);
  assert.deepEqual(t.linhas, []);
});

console.log(`\n  justica: ${ok} teste(s) verde(s)`);
