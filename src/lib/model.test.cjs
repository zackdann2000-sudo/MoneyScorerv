/**
 * Teste do motor — duas mudanças de precisão cobertas aqui.
 *
 * 1. **Peso do xG proporcional à cobertura (S2).** O blend gols×xG era 50/50
 *    fixo, então UM jogo com xG carregava metade do ataque do time. Agora o peso
 *    do xG é `0.5 · min(1, cobertura / 0.5)`: só satura em 50% quando metade da
 *    janela tem xG de verdade.
 *
 * 2. **Grade adaptativa (em vez de GRADE_MAX = 8 fixo).** A grade de placares
 *    passava a cobrir a cauda: `gradeMaxPara(lh, la)` cresce até a probabilidade
 *    restante ser desprezível. Sem Monte Carlo — nada de ruído amostral.
 *
 * Regra de ouro dos dois testes: com dado "cheio" (cobertura 100%, λ baixo) o
 * resultado tem que ser IDÊNTICO ao de antes. Correção de precisão que muda
 * número de caso normal não é precisão, é regressão.
 */
const assert = require("assert");
const { teamRates, runModel, gradeMaxPara, GRADE_MIN, GRADE_MAX_TETO, CAUDA_EPS, RHO } = require("./model.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

let seq = 0;
/** HistGame mínimo válido — todos os campos que o motor lê. */
const jogo = (o = {}) => ({
  id: `g${seq++}`,
  date: o.date ?? "2026-01-01T00:00:00Z",
  league: "eng.1",
  home: o.home ?? true,
  gf: o.gf ?? 1,
  ga: o.ga ?? 1,
  res: o.res ?? "E",
  xgEst: null,
  oppXgEst: null,
  corners: 5,
  oppCorners: 5,
  yellow: 2,
  red: 0,
  oppYellow: 2,
  oppRed: 0,
  fouls: 10,
  oppFouls: 10,
  sot: 4,
  oppSot: 4,
  shots: 12,
  poss: 50,
  htGf: null,
  htGa: null,
  ...o,
});

/** 10 jogos com os mesmos gols; `comXg` diz quantos deles têm xG publicado. */
const serie = (n, gf, ga, comXg = 0, xg = 3) =>
  Array.from({ length: n }, (_, i) =>
    jogo({
      gf,
      ga,
      date: new Date(Date.parse("2026-01-01T00:00:00Z") + i * 86400000).toISOString(),
      ...(i < comXg ? { xgF: xg, xgA: xg, xgFonte: "api-football" } : {}),
    }),
  );

const AGORA = "2026-06-01T00:00:00Z";

/* ============================================================
   1. S2 — peso do xG proporcional à cobertura
   ============================================================ */

t("cobertura 100% mantém o blend histórico 50/50 (nada muda no caso cheio)", () => {
  const r = teamRates(serie(10, 1, 1, 10, 3), { agora: AGORA });
  assert.strictEqual(r.xgCoverage, 1);
  // 0.5 * 1 gol + 0.5 * 3 xG = 2.00 — exatamente o número do motor antigo
  assert.strictEqual(r.weightedGfXg, 2);
});

t("cobertura 10% NÃO carrega metade do ataque (era 2.00, agora ~1.20)", () => {
  const r = teamRates(serie(10, 1, 1, 1, 3), { agora: AGORA });
  assert.ok(Math.abs(r.xgCoverage - 0.1) < 1e-9, `cobertura ${r.xgCoverage}`);
  // peso do xG = 0.5 * min(1, 0.1/0.5) = 0.1 → 0.9*1 + 0.1*3 = 1.20
  assert.ok(Math.abs(r.weightedGfXg - 1.2) < 1e-6, `weightedGfXg ${r.weightedGfXg}`);
  assert.ok(r.weightedGfXg < 1.5, "um jogo de xG não manda no λ do time");
});

t("cobertura 50% é o ponto de saturação: peso cheio de 0.5", () => {
  const meio = teamRates(serie(10, 1, 1, 5, 3), { agora: AGORA });
  const maisQueMeio = teamRates(serie(10, 1, 1, 8, 3), { agora: AGORA });
  assert.strictEqual(meio.weightedGfXg, 2, "50% de cobertura já usa o peso cheio");
  assert.strictEqual(maisQueMeio.weightedGfXg, 2, "e não passa disso");
});

t("peso do xG cresce monotonicamente com a cobertura", () => {
  const a = teamRates(serie(10, 1, 1, 1, 3), { agora: AGORA }).weightedGfXg;
  const b = teamRates(serie(10, 1, 1, 3, 3), { agora: AGORA }).weightedGfXg;
  const c = teamRates(serie(10, 1, 1, 5, 3), { agora: AGORA }).weightedGfXg;
  assert.ok(a < b && b < c, `${a} < ${b} < ${c}`);
});

t("sem xG nenhum, weightedGfXg é a média de gols pura (como antes)", () => {
  const r = teamRates(serie(10, 1.5, 1, 0), { agora: AGORA });
  assert.strictEqual(r.xgCoverage, 0);
  assert.ok(Math.abs(r.weightedGfXg - 1.5) < 1e-9, `weightedGfXg ${r.weightedGfXg}`);
});

t("o lado defensivo (weightedGaXg) segue a mesma regra de cobertura", () => {
  const r = teamRates(serie(10, 1, 1, 1, 4), { agora: AGORA });
  assert.ok(r.weightedGaXg < 1.5, `só 10% de cobertura não move a defesa para o xG: ${r.weightedGaXg}`);
});

/* ============================================================
   2. Grade adaptativa
   ============================================================ */

const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));
const pois = (k, l) => (Math.pow(l, k) * Math.exp(-l)) / fact(k);
const tau = (x, y, lh, la) => {
  if (x === 0 && y === 0) return 1 - lh * la * RHO;
  if (x === 0 && y === 1) return 1 + lh * RHO;
  if (x === 1 && y === 0) return 1 + la * RHO;
  if (x === 1 && y === 1) return 1 - RHO;
  return 1;
};
/** Réplica independente da grade, para comparar com o motor. */
const grade = (lh, la, max) => {
  let pH = 0, pD = 0, pA = 0, o25 = 0, total = 0;
  for (let x = 0; x <= max; x++)
    for (let y = 0; y <= max; y++) {
      const p = Math.max(0, pois(x, lh) * pois(y, la) * tau(x, y, lh, la));
      total += p;
      if (x > y) pH += p;
      else if (x === y) pD += p;
      else pA += p;
      if (x + y > 2.5) o25 += p;
    }
  return { pH: pH / total, pD: pD / total, pA: pA / total, o25: o25 / total };
};

t("gradeMaxPara: λ baixíssimo fica no piso 8 (nenhum custo extra)", () => {
  assert.strictEqual(gradeMaxPara(0.3, 0.2), GRADE_MIN);
  assert.strictEqual(GRADE_MIN, 8, "o piso é o antigo GRADE_MAX");
});

t("gradeMaxPara: λ normal já passa de 8, mas o efeito é invisível na 4ª casa", () => {
  const max = gradeMaxPara(1.6, 1.2);
  assert.ok(max >= GRADE_MIN && max <= 14, `λ 1,6/1,2 → ${max}`);
  const cauda = (l) => {
    let cdf = 0;
    for (let k = 0; k <= max; k++) cdf += pois(k, l);
    return 1 - cdf;
  };
  assert.ok(cauda(1.6) <= CAUDA_EPS, `cauda ${cauda(1.6)} pequena demais para importar`);
});

t("gradeMaxPara: λ alto cresce e a cauda fica abaixo de CAUDA_EPS", () => {
  const max = gradeMaxPara(4.5, 4.2);
  assert.ok(max > GRADE_MIN, `λ alto precisa de grade maior que 8, veio ${max}`);
  const cauda = (l) => {
    let cdf = 0;
    for (let k = 0; k <= max; k++) cdf += pois(k, l);
    return 1 - cdf;
  };
  assert.ok(cauda(4.5) <= CAUDA_EPS, `cauda mandante ${cauda(4.5)}`);
  assert.ok(cauda(4.2) <= CAUDA_EPS, `cauda visitante ${cauda(4.2)}`);
});

t("gradeMaxPara: λ absurdo é limitado pelo teto (não estoura memória)", () => {
  assert.strictEqual(gradeMaxPara(50, 50), GRADE_MAX_TETO);
  const max = gradeMaxPara(3, 3);
  assert.ok(max <= GRADE_MAX_TETO);
});

t("gradeMaxPara: monotônica no λ", () => {
  const a = gradeMaxPara(2, 2), b = gradeMaxPara(3, 3), c = gradeMaxPara(4, 4);
  assert.ok(a <= b && b <= c, `${a} <= ${b} <= ${c}`);
});

t("runModel usa grade adaptativa: over 2.5 de λ alto bate com a cauda inteira", () => {
  // ataque muito alto nos dois lados → λ no teto (4,5 / 4,2), onde a cauda pesa
  const casa = serie(10, 3.6, 2.6);
  const fora = serie(10, 3.6, 2.6);
  const m = runModel("Casa", "Fora", casa, fora, 2.65, undefined, null, { agora: AGORA }, null, null);
  assert.strictEqual(m.status, "ok");
  const lh = m.lambdaHome, la = m.lambdaAway;
  assert.ok(lh >= 4 && la >= 4, `λ alto de verdade: ${lh}/${la}`);
  const truncado = grade(lh, la, 8);
  const inteiro = grade(lh, la, 40);
  // o teste tem dentes: a grade 8 subestima a cauda de forma mensurável
  assert.ok(inteiro.o25 - truncado.o25 > 3e-4, `diferença de truncamento ${inteiro.o25 - truncado.o25}`);
  // e o motor publica o número da cauda inteira, não o truncado
  assert.ok(Math.abs(m.probs.over25 - inteiro.o25) < 1e-4, `publicado ${m.probs.over25} vs inteiro ${inteiro.o25}`);
  assert.ok(Math.abs(m.probs.over25 - inteiro.o25) < Math.abs(m.probs.over25 - truncado.o25), "mais perto do exato");
});

t("runModel: 1X2 continua normalizado e λ baixo não muda com a grade nova", () => {
  const casa = serie(10, 1.1, 1.2);
  const fora = serie(10, 1.0, 1.1);
  const m = runModel("Casa", "Fora", casa, fora, 2.65, undefined, null, { agora: AGORA }, null, null);
  const soma = m.probs.home + m.probs.draw + m.probs.away;
  assert.ok(Math.abs(soma - 1) < 1e-3, `soma 1X2 ${soma}`);
  const ref = grade(m.lambdaHome, m.lambdaAway, 8);
  assert.ok(Math.abs(m.probs.home - ref.pH) < 3e-3, "λ baixo: grade 8 e adaptativa dão o mesmo número");
});

/* ============================================================
   3. Mando medido da liga (P1) entra no λ
   ============================================================ */

t("sem parâmetros de liga, o mando é o prior 1.18/0.92 (nada muda)", () => {
  const casa = serie(10, 1.5, 1.0);
  const fora = serie(10, 1.5, 1.0);
  const padrao = runModel("Casa", "Fora", casa, fora, 2.65, undefined, null, { agora: AGORA }, null, null);
  const explicito = runModel("Casa", "Fora", casa, fora, 2.65, undefined, null, { agora: AGORA }, null, {
    liga: { mandoCasa: 1.18, mandoFora: 0.92 },
  });
  assert.strictEqual(explicito.lambdaHome, padrao.lambdaHome);
  assert.strictEqual(explicito.lambdaAway, padrao.lambdaAway);
});

t("mando medido da liga move o λ de cada lado (P1 ligado ao motor)", () => {
  const casa = serie(10, 1.5, 1.0);
  const fora = serie(10, 1.5, 1.0);
  const base = runModel("Casa", "Fora", casa, fora, 2.65, undefined, null, { agora: AGORA }, null, null);
  // par medido com a mesma soma (2,10): mandante mais forte que o prior
  const forte = runModel("Casa", "Fora", casa, fora, 2.65, undefined, null, { agora: AGORA }, null, {
    liga: { mandoCasa: 1.3, mandoFora: 0.8 },
  });
  assert.ok(forte.lambdaHome > base.lambdaHome, `casa ${forte.lambdaHome} vs ${base.lambdaHome}`);
  assert.ok(forte.lambdaAway < base.lambdaAway, `fora ${forte.lambdaAway} vs ${base.lambdaAway}`);
});

console.log(`\n✅ model: ${ok} asserção(ões) verde(s)`);
