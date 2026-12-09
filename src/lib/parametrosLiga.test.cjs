/**
 * Teste do módulo de parâmetros de liga (P1 — empirical Bayes).
 *
 * A regra que este teste protege: **sem dado, o motor continua exatamente como
 * antes**. Com `jogos` insuficiente a função devolve o par prior 1.18/0.92 e
 * média 2.65 — os mesmos números que estavam fixos no `model.ts`. Com dado
 * suficiente, o par medido entra puxado pelo prior, nunca cru.
 */
const assert = require("assert");
const {
  GOLS_PRIOR_GLOBAL,
  SOMA_MANDO,
  RAZAO_MANDO_PRIOR,
  K_JOGOS_PRIOR,
  MIN_JOGOS_LIGA,
  RAZAO_MIN,
  RAZAO_MAX,
  parametrosDeLiga,
  razaoParaMando,
} = require("./parametrosLiga.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

/** n jogos com os mesmos gols por lado — série sintética reprodutível. */
const serie = (n, casa, fora) =>
  Array.from({ length: n }, () => ({ homeGoals: casa, awayGoals: fora }));

const perto = (a, b, tol = 0.005) => Math.abs(a - b) <= tol;

/* ---------------- 1. prior: nada muda sem dado ---------------- */

t("sem jogos devolve exatamente o prior do motor (2.65 / 1.18 / 0.92)", () => {
  const p = parametrosDeLiga([]);
  assert.strictEqual(p.mediaGols, GOLS_PRIOR_GLOBAL);
  assert.strictEqual(p.mandoCasa, 1.18);
  assert.strictEqual(p.mandoFora, 0.92);
  assert.strictEqual(p.medido, false);
  assert.strictEqual(p.fonte, "prior");
  assert.strictEqual(p.jogos, 0);
});

t("lista nula/undefined não explode e devolve o prior", () => {
  for (const v of [null, undefined, []]) {
    const p = parametrosDeLiga(v);
    assert.strictEqual(p.mediaGols, GOLS_PRIOR_GLOBAL);
    assert.strictEqual(p.mandoCasa, 1.18);
  }
});

t("amostra curta (3 jogos) continua 'prior' e não vira número de liga", () => {
  const p = parametrosDeLiga(serie(3, 3, 1));
  assert.strictEqual(p.medido, false, "3 jogos não são amostra de liga");
  assert.strictEqual(p.fonte, "prior");
  assert.strictEqual(p.jogos, 3, "conta os jogos válidos mesmo sem medir");
});

/* ---------------- 2. invariantes geométricas ---------------- */

t("mandoCasa + mandoFora = SOMA_MANDO (2.10) sempre — o nível de gols não muda", () => {
  for (const jogos of [[], serie(3, 2, 1), serie(40, 2.1, 1.1), serie(200, 0.2, 3)]) {
    const p = parametrosDeLiga(jogos);
    assert.ok(perto(p.mandoCasa + p.mandoFora, SOMA_MANDO, 0.002), `soma ${p.mandoCasa}+${p.mandoFora}`);
  }
});

t("liga cujo mando medido é o do prior devolve 1.18/0.92 (ponto fixo)", () => {
  // razão prior = 1.18/0.92; gols por lado que produzem exatamente essa razão
  const p = parametrosDeLiga(serie(200, 1.28, 0.998));
  assert.ok(perto(p.razaoMando, RAZAO_MANDO_PRIOR, 0.02), `razão ${p.razaoMando}`);
  assert.ok(perto(p.mandoCasa, 1.18, 0.02));
  assert.ok(perto(p.mandoFora, 0.92, 0.02));
});

t("razaoParaMando reproduz o par prior e mantém a soma", () => {
  const par = razaoParaMando(RAZAO_MANDO_PRIOR);
  assert.strictEqual(par.casa, 1.18);
  assert.strictEqual(par.fora, 0.92);
  for (const r of [1.0, 1.1, 1.5, 1.8]) {
    const q = razaoParaMando(r);
    assert.ok(perto(q.casa + q.fora, SOMA_MANDO, 0.002));
    // r = 1,0 é o caso neutro: casa = fora = 1,05. Acima disso o mandante é maior.
    assert.ok(q.casa >= q.fora, `razão ${r}: casa ${q.casa} ≠ fora ${q.fora}`);
    if (r > 1) assert.ok(q.casa > q.fora, "mandante maior quando a razão > 1");
  }
});

/* ---------------- 3. média de gols com shrinkage ---------------- */

t("liga de 100 jogos com 2.2 gols/jogo fica entre 2.2 e o prior 2.65", () => {
  const p = parametrosDeLiga(serie(100, 1.2, 1.0)); // 2.2 gols/jogo
  const esperado = (100 * 2.2 + K_JOGOS_PRIOR * GOLS_PRIOR_GLOBAL) / (100 + K_JOGOS_PRIOR);
  assert.ok(perto(p.mediaGols, Math.round(esperado * 100) / 100), `${p.mediaGols} vs ${esperado}`);
  assert.ok(p.mediaGols > 2.2, "shrink puxa para o prior");
  assert.ok(p.mediaGols < GOLS_PRIOR_GLOBAL, "mas a liga pesa mais que o prior");
  assert.strictEqual(p.medido, true);
  assert.strictEqual(p.fonte, "liga");
});

t("mais jogos = menos prior (pesoLiga cresce e converge)", () => {
  const p20 = parametrosDeLiga(serie(20, 1.0, 0.8));
  const p200 = parametrosDeLiga(serie(200, 1.0, 0.8));
  assert.ok(p200.pesoLiga > p20.pesoLiga);
  assert.ok(p200.mediaGols < p20.mediaGols, "200 jogos de liga baixa puxam mais para baixo");
  assert.ok(p200.pesoLiga < 1, "nunca 100%: o prior nunca é descartado");
});

t("mediaGolsCasa/Fora seguem o par de mando (meia-liga vezes multiplicador)", () => {
  const p = parametrosDeLiga(serie(100, 1.4, 1.0));
  assert.ok(perto(p.mediaGolsCasa, (p.mediaGols / 2) * p.mandoCasa, 0.01));
  assert.ok(perto(p.mediaGolsFora, (p.mediaGols / 2) * p.mandoFora, 0.01));
  assert.ok(p.mediaGolsCasa > p.mediaGolsFora);
});

/* ---------------- 4. mando medido ---------------- */

t("liga com mando forte (1.4 casa : 1.0 fora) sobe o multiplicador de casa", () => {
  const p = parametrosDeLiga(serie(150, 1.4, 1.0));
  assert.ok(p.mandoCasa > 1.18, `casa ${p.mandoCasa}`);
  assert.ok(p.mandoFora < 0.92, `fora ${p.mandoFora}`);
  assert.ok(perto(p.razaoMando, 1.4, 0.06), `razão ${p.razaoMando}`);
});

t("liga com mando fraco desce o multiplicador de casa", () => {
  const p = parametrosDeLiga(serie(150, 1.05, 1.05));
  assert.ok(p.mandoCasa < 1.18, `casa ${p.mandoCasa}`);
  assert.ok(p.mandoFora > 0.92);
});

t("razão medida é clampada em [RAZAO_MIN, RAZAO_MAX]", () => {
  const absurdaBaixo = parametrosDeLiga(serie(100, 0.2, 2.0)); // razão 0.1
  const absurdaAlto = parametrosDeLiga(serie(100, 3.0, 0.5)); // razão 6
  assert.ok(absurdaBaixo.razaoMando >= RAZAO_MIN);
  assert.ok(absurdaAlto.razaoMando <= RAZAO_MAX);
});

t("liga sem gol fora de casa não divide por zero", () => {
  const p = parametrosDeLiga(serie(30, 1.5, 0));
  assert.ok(Number.isFinite(p.razaoMando));
  assert.ok(Number.isFinite(p.mandoCasa) && Number.isFinite(p.mandoFora));
  assert.ok(p.razaoMando <= RAZAO_MAX);
});

/* ---------------- 5. higiene de entrada ---------------- */

t("jogos inválidos (null, NaN, negativo) são ignorados, não contados", () => {
  const jogos = [
    { homeGoals: 1, awayGoals: 1 },
    { homeGoals: null, awayGoals: 2 },
    { homeGoals: 2, awayGoals: NaN },
    { homeGoals: -1, awayGoals: 1 },
    { homeGoals: "2", awayGoals: "0" }, // string numérica é aceita
    { homeGoals: undefined, awayGoals: undefined },
  ];
  const p = parametrosDeLiga(jogos);
  assert.strictEqual(p.jogos, 2, "só os 2 válidos contam");
});

t("resultado é determinístico e arredondado (não vaza float sujo)", () => {
  const a = parametrosDeLiga(serie(37, 1.3, 1.1));
  const b = parametrosDeLiga(serie(37, 1.3, 1.1));
  assert.deepStrictEqual(a, b);
  assert.strictEqual(a.mediaGols, Math.round(a.mediaGols * 100) / 100);
  assert.strictEqual(a.mandoCasa, Math.round(a.mandoCasa * 1000) / 1000);
});

t("liga mede a partir de MIN_JOGOS_LIGA", () => {
  assert.strictEqual(parametrosDeLiga(serie(MIN_JOGOS_LIGA - 1, 2, 1)).medido, false);
  assert.strictEqual(parametrosDeLiga(serie(MIN_JOGOS_LIGA, 2, 1)).medido, true);
});

console.log(`\n✅ parametrosLiga: ${ok} asserção(ões) verde(s)`);
