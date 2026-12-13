/**
 * Testes de limites extremos para `gradeMaxPara` (`lib/model`).
 *
 * Garante que o teto adaptativo da grade de placares seja sempre um inteiro
 * dentro do intervalo `[GRADE_MIN, GRADE_MAX_TETO]`, mesmo sob lambdas e `eps`
 * extremos ou inválidos.
 */
const assert = require("assert");
const {
  gradeMaxPara,
  GRADE_MIN,
  GRADE_MAX_TETO,
  CAUDA_EPS,
} = require("./model.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

const assertDentroDosLimites = (resultado, contexto) => {
  assert.strictEqual(
    Number.isInteger(resultado),
    true,
    `${contexto}: deve retornar inteiro (${resultado})`,
  );
  assert.ok(
    resultado >= GRADE_MIN && resultado <= GRADE_MAX_TETO,
    `${contexto}: ${resultado} fora de [${GRADE_MIN}, ${GRADE_MAX_TETO}]`,
  );
};

t("gradeMaxPara: mantém limites entre GRADE_MIN e GRADE_MAX_TETO para lambdas extremos", () => {
  const lambdasExtremos = [
    0,
    -0,
    -1,
    -50,
    1e-12,
    0.01,
    0.5,
    4.5,
    20,
    50,
    500,
    1e6,
    1e10,
    Number.MAX_VALUE,
    Number.MIN_VALUE,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ];

  for (const lh of lambdasExtremos) {
    for (const la of lambdasExtremos) {
      assertDentroDosLimites(gradeMaxPara(lh, la), `lh=${lh}, la=${la}`);
    }
  }
});

t("gradeMaxPara: respeita exatamente o piso e o teto nos extremos", () => {
  assert.strictEqual(gradeMaxPara(0, 0), GRADE_MIN);
  assert.strictEqual(gradeMaxPara(0.05, 0.05), GRADE_MIN);
  assert.strictEqual(gradeMaxPara(-3, -2), GRADE_MIN);
  assert.strictEqual(gradeMaxPara(Number.NaN, Number.POSITIVE_INFINITY), GRADE_MIN);

  assert.strictEqual(gradeMaxPara(50, 50), GRADE_MAX_TETO);
  assert.strictEqual(gradeMaxPara(0.2, 50), GRADE_MAX_TETO);
  assert.strictEqual(gradeMaxPara(50, 0.2), GRADE_MAX_TETO);
});

t("gradeMaxPara: mantém limites mesmo com valores extremos de eps", () => {
  const epsExtremos = [0, -1, 1e-15, CAUDA_EPS, 0.99, 2, Number.NaN, Number.POSITIVE_INFINITY];

  for (const eps of epsExtremos) {
    assertDentroDosLimites(gradeMaxPara(0.1, 0.1, eps), `baixo eps=${eps}`);
    assertDentroDosLimites(gradeMaxPara(4.5, 4.2, eps), `alto eps=${eps}`);
    assertDentroDosLimites(gradeMaxPara(100, 100, eps), `extremo eps=${eps}`);
  }
});

console.log(`\n✅ gradeMaxPara: ${ok} suíte(s) verde(s)`);
