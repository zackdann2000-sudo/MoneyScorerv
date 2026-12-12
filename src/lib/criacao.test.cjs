const assert = require("assert");
const {
  CRIACAO_REF,
  PESO_CRIACAO_XG,
  PESO_XAG_ASSIST,
  LIMITE_PROG_PASSES,
  fatorCriacao,
  ajusteXgPorCriacao,
  ajusteCriacaoDoJogo,
  ajusteAssistenciasPorXag,
  ajustePassesPorProgressao,
} = require("./criacao.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

const perto = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/* ---------------- 1. fatorCriacao ---------------- */

t("sem perfil: fator 1 e nada aplicado (ausência não vira ajuste)", () => {
  const r = fatorCriacao(null);
  assert.strictEqual(r.fator, 1);
  assert.strictEqual(r.aplicado, false);
  assert.ok(/não foi ajustado/.test(r.motivo));
});

t("na mediana exata: fator 1", () => {
  const r = fatorCriacao({ xag90: CRIACAO_REF.xag90, progPasses90: CRIACAO_REF.progPasses90 });
  assert.ok(perto(r.fator, 1));
  assert.strictEqual(r.aplicado, false);
});

t("acima da mediana sobe e é limitado a ±PESO_CRIACAO_XG", () => {
  const r = fatorCriacao({ xag90: CRIACAO_REF.xag90 * 3, progPasses90: CRIACAO_REF.progPasses90 * 3 });
  assert.ok(r.fator > 1);
  assert.ok(perto(r.fator, 1 + PESO_CRIACAO_XG), `fator ${r.fator} deveria bater no teto`);
  assert.strictEqual(r.aplicado, true);
});

t("muito abaixo da mediana desce e encosta no piso -6%", () => {
  const r = fatorCriacao({ xag90: 0.0001, progPasses90: 0.0001 });
  // valor 0 é rejeitado como "ausente", então o desvio chega perto de -1 sem tocar.
  assert.ok(perto(r.fator, 1 - PESO_CRIACAO_XG, 2e-3), `fator ${r.fator}`);
});

t("com uma métrica só, ela responde por todo o ajuste", () => {
  const so = fatorCriacao({ xag90: CRIACAO_REF.xag90 * 3 });
  assert.ok(perto(so.fator, 1 + PESO_CRIACAO_XG));
});

t("a segunda métrica na mediana puxa o resultado para zero", () => {
  const dois = fatorCriacao({ xag90: CRIACAO_REF.xag90 * 3, progPasses90: CRIACAO_REF.progPasses90 });
  assert.ok(dois.fator > 1 && dois.fator < 1 + PESO_CRIACAO_XG, `fator ${dois.fator}`);
  assert.ok(perto(dois.fator, 1 + PESO_CRIACAO_XG * 0.6, 1e-3));
});

/* ---------------- 2. ajusteXgPorCriacao ---------------- */

t("ajuste no xG estimado multiplica, sem mexer em inválido", () => {
  const r = ajusteXgPorCriacao(1.4, { xag90: CRIACAO_REF.xag90 * 3, progPasses90: CRIACAO_REF.progPasses90 * 3 });
  assert.ok(perto(r.xg, 1.4 * (1 + PESO_CRIACAO_XG), 1e-3));
  const zero = ajusteXgPorCriacao(0, { xag90: 1 });
  assert.strictEqual(zero.xg, 0);
  assert.strictEqual(zero.aplicado, false);
});

/* ---------------- 3. ajusteCriacaoDoJogo ---------------- */

t("par do jogo: só o lado com perfil se move", () => {
  const r = ajusteCriacaoDoJogo({ home: { xag90: CRIACAO_REF.xag90 * 3 }, away: null });
  assert.strictEqual(r.aplicado, true);
  assert.ok(r.fatorCasa > 1);
  assert.strictEqual(r.fatorFora, 1);
  assert.ok(/Mandante/.test(r.aviso) && !/Visitante/.test(r.aviso));
});

t("par vazio não aplica nada e não inventa aviso", () => {
  const r = ajusteCriacaoDoJogo(null);
  assert.strictEqual(r.aplicado, false);
  assert.strictEqual(r.fatorCasa, 1);
  assert.strictEqual(r.fatorFora, 1);
  assert.strictEqual(r.aviso, null);
});

/* ---------------- 4. assistências por xAG ---------------- */

t("xAG calibra assistências com peso 55%", () => {
  const r = ajusteAssistenciasPorXag(0.4, 0.8);
  assert.strictEqual(r.aplicado, true);
  assert.ok(perto(r.lambda, PESO_XAG_ASSIST * 0.8 + (1 - PESO_XAG_ASSIST) * 0.4, 1e-4));
});

t("sem xAG devolve a média e diz por quê", () => {
  const r = ajusteAssistenciasPorXag(0.4, null);
  assert.strictEqual(r.lambda, 0.4);
  assert.strictEqual(r.aplicado, false);
  assert.ok(/Sem xAG/.test(r.motivo));
});

t("xAG absurdo fica limitado a 2,5× a média", () => {
  const r = ajusteAssistenciasPorXag(0.2, 40);
  assert.ok(r.lambda <= 0.2 * 2.5 + 1e-9);
});

/* ---------------- 5. passes por progressão ---------------- */

t("na mediana de progressivos o fator é 1", () => {
  const r = ajustePassesPorProgressao(30, CRIACAO_REF.progPasses90);
  assert.ok(perto(r.fator, 1));
  assert.strictEqual(r.lambda, 30);
  assert.strictEqual(r.aplicado, false);
});

t("volume progressivo alto sobe mas para no limite", () => {
  const r = ajustePassesPorProgressao(30, CRIACAO_REF.progPasses90 * 100);
  assert.ok(perto(r.fator, LIMITE_PROG_PASSES.max));
  assert.ok(perto(r.lambda, 30 * LIMITE_PROG_PASSES.max, 1e-4));
});

t("volume progressivo baixo desce mas para no piso", () => {
  const r = ajustePassesPorProgressao(30, CRIACAO_REF.progPasses90 / 100);
  assert.ok(perto(r.fator, LIMITE_PROG_PASSES.min));
});

t("sem progressivos: média intacta", () => {
  const r = ajustePassesPorProgressao(28, null);
  assert.strictEqual(r.lambda, 28);
  assert.strictEqual(r.fator, 1);
  assert.strictEqual(r.aplicado, false);
});

console.log(`\n${ok} testes de criacao passaram`);
