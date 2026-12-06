const assert = require("assert");
const {
  probs1x2,
  brierObservacao,
  brierDoRho,
  logLossDoRho,
  curvaDeRho,
  rhoOtimo,
  RHO_LITERATURA,
  RHO_MIN,
  RHO_MAX,
  MIN_OBS_CONFIAVEL,
} = require("./rhoOtimo.js");
const { RHO } = require("./model.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

/* ---------------- 1. grade 1X2 ---------------- */
t("o ρ em uso no motor é o da literatura (-0.06)", () => {
  assert.strictEqual(RHO, -0.06);
  assert.strictEqual(RHO_LITERATURA, -0.06);
});

t("probs1x2 soma 1 em λ normais", () => {
  for (const [lh, la] of [[1.4, 1.1], [0.8, 2.2], [2.6, 0.6]]) {
    const p = probs1x2(lh, la, RHO);
    assert.ok(Math.abs(p.home + p.draw + p.away - 1) < 1e-9, `soma ${p.home + p.draw + p.away}`);
    for (const v of [p.home, p.draw, p.away]) assert.ok(v >= 0 && v <= 1);
  }
});

t("λ inválido devolve zeros (não NaN)", () => {
  for (const [lh, la] of [[0, 1], [-1, 1], [NaN, 1], [1.2, 0]]) {
    const p = probs1x2(lh, la, RHO);
    assert.deepStrictEqual(p, { home: 0, draw: 0, away: 0 });
  }
});

t("ρ negativo aumenta o peso do empate em jogo de λ baixo", () => {
  const semAjuste = probs1x2(1.1, 0.9, 0);
  const comAjuste = probs1x2(1.1, 0.9, -0.06);
  assert.ok(comAjuste.draw > semAjuste.draw, `ρ<0 deve inflar 0-0/1-1: ${comAjuste.draw} vs ${semAjuste.draw}`);
});

t("ρ positivo esvazia o empate", () => {
  assert.ok(probs1x2(1.1, 0.9, 0.06).draw < probs1x2(1.1, 0.9, 0).draw);
});

/* ---------------- 2. Brier / log-loss ---------------- */
t("Brier perfeito = 0; 100% na classe errada = 2", () => {
  assert.strictEqual(brierObservacao({ home: 1, draw: 0, away: 0 }, "home"), 0);
  assert.strictEqual(brierObservacao({ home: 0, draw: 0, away: 1 }, "home"), 2);
  // 50/50 entre acertar e errar → 0,5 de Brier
  assert.strictEqual(brierObservacao({ home: 0.5, draw: 0.5, away: 0 }, "home"), 0.5);
});

t("Brier de 3 classes fica em [0,2]", () => {
  const b = brierObservacao({ home: 0.5, draw: 0.3, away: 0.2 }, "away");
  assert.ok(b > 0 && b < 2);
});

t("log-loss pune confiança errada mais que o Brier", () => {
  const obs = [{ lambdaHome: 1.3, lambdaAway: 1.3, resultado: "away" }];
  assert.ok(logLossDoRho(obs, RHO) > 1);
});

t("amostra vazia devolve NaN, não 0", () => {
  assert.ok(Number.isNaN(brierDoRho([], RHO)));
  assert.ok(Number.isNaN(logLossDoRho([], RHO)));
});

/* ---------------- 3. varredura ---------------- */
t("a curva cobre o intervalo e é finita", () => {
  const obs = [{ lambdaHome: 1.4, lambdaAway: 1.1, resultado: "home" }];
  const curva = curvaDeRho(obs);
  assert.strictEqual(curva.length, 41); // -0.20 .. 0.20 de 0.01 em 0.01
  assert.strictEqual(curva[0].rho, RHO_MIN);
  assert.strictEqual(curva[curva.length - 1].rho, RHO_MAX);
  for (const p of curva) assert.ok(Number.isFinite(p.brier));
});

/* ---------------- 4. ρ ótimo com dado sintético honesto ---------------- */
/**
 * Gera observações DETERMINÍSTICAS a partir da grade de um ρ conhecido:
 * cada célula (x,y) contribui com `round(p * N)` jogos e o resultado que ela
 * implica. Sem `Math.random`, então o teste é reprodutível.
 */
function obsSinteticas(rhoGerador, N = 600, lh = 1.25, la = 1.05) {
  const MAX = 8;
  const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));
  const pois = (k, l) => (Math.pow(l, k) * Math.exp(-l)) / fact(k);
  const tau = (x, y) => {
    if (x === 0 && y === 0) return 1 - lh * la * rhoGerador;
    if (x === 0 && y === 1) return 1 + lh * rhoGerador;
    if (x === 1 && y === 0) return 1 + la * rhoGerador;
    if (x === 1 && y === 1) return 1 - rhoGerador;
    return 1;
  };
  const celulas = [];
  let total = 0;
  for (let x = 0; x <= MAX; x++) {
    for (let y = 0; y <= MAX; y++) {
      const p = Math.max(0, pois(x, lh) * pois(y, la) * tau(x, y));
      total += p;
      celulas.push({ x, y, p });
    }
  }
  const obs = [];
  for (const c of celulas) {
    const n = Math.round((c.p / total) * N);
    const resultado = c.x > c.y ? "home" : c.x === c.y ? "draw" : "away";
    for (let i = 0; i < n; i++) obs.push({ lambdaHome: lh, lambdaAway: la, resultado });
  }
  return obs;
}

t("o ρ ótimo encontra o gerador quando a amostra é grande", () => {
  // λ = 1.0 nos dois lados e ~6k jogos: é o regime em que o efeito do ρ no
  // Brier fica grande o bastante para o IC pareado fechar (z > 1.96).
  const obs = obsSinteticas(-0.15, 6000, 1.0, 1.0);
  const r = rhoOtimo(obs);
  assert.ok(r.confiavel, `deveria ser confiável: ${r.motivo}`);
  assert.ok(Math.abs(r.rho - -0.15) <= 0.03, `esperado ≈ -0.15, veio ${r.rho}`);
  assert.ok(r.brier < r.brierLiteratura, "o ρ estimado precisa bater a literatura nesta amostra");
});

t("amostra pequena NÃO é confiável e mantém a literatura", () => {
  const obs = obsSinteticas(-0.12, 40);
  const r = rhoOtimo(obs);
  assert.strictEqual(r.confiavel, false);
  assert.strictEqual(r.rho, RHO_LITERATURA);
  assert.ok(r.observacoes < MIN_OBS_CONFIAVEL);
  assert.ok(/literatura/i.test(r.motivo));
  assert.ok(r.curva.length > 0, "a curva continua disponível para inspeção");
});

t("empate técnico também mantém a literatura", () => {
  // Gerado com ρ = -0.06 (o próprio valor da literatura): não há ganho a caçar.
  const obs = obsSinteticas(-0.06, 3000);
  const r = rhoOtimo(obs);
  assert.strictEqual(r.rho, RHO_LITERATURA);
  assert.ok(/empate técnico|ganha apenas/i.test(r.motivo), r.motivo);
});

t("sem observação devolve a literatura com motivo", () => {
  const r = rhoOtimo([]);
  assert.strictEqual(r.rho, RHO_LITERATURA);
  assert.strictEqual(r.confiavel, false);
  assert.ok(Number.isNaN(r.brier));
  assert.ok(/Sem observação/i.test(r.motivo));
});

t("resultado traz brierZero como régua do Poisson puro", () => {
  const r = rhoOtimo(obsSinteticas(-0.12, 500));
  assert.ok(Number.isFinite(r.brierZero));
});

console.log(`\n✅ rhoOtimo: ${ok} asserção(ões) verde(s)`);
