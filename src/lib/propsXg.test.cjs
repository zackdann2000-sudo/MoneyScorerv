const assert = require("assert");
const {
  calibrarLambdaComXg,
  calcularProp,
  PESO_XG_INDIVIDUAL,
  PESO_XG_TIME,
  TETO_XG_SOBRE_MEDIA,
  MERCADOS_CALIBRAVEIS,
  MERCADOS,
} = require("./playerPropsEngine.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

const perto = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/* ---------------- 1. calibrarLambdaComXg ---------------- */
t("as constantes da calibração são as da regra", () => {
  assert.strictEqual(PESO_XG_INDIVIDUAL, 0.6);
  assert.strictEqual(PESO_XG_TIME, 0.35);
  assert.strictEqual(TETO_XG_SOBRE_MEDIA, 2.5);
});

t("com xG individual: 60% xG + 40% média", () => {
  const r = calibrarLambdaComXg(0.4, { xgJogadorJogo: 0.9 });
  assert.strictEqual(r.fonte, "xg_individual");
  assert.strictEqual(r.aplicado, true);
  assert.ok(perto(r.lambda, 0.6 * 0.9 + 0.4 * 0.4), `veio ${r.lambda}`);
});

t("xG individual manda mesmo quando o time também tem xG", () => {
  const r = calibrarLambdaComXg(0.4, { xgJogadorJogo: 0.9, xgTimeJogo: 2.0, shareJogador: 0.5 });
  assert.strictEqual(r.fonte, "xg_individual");
});

t("sem xG individual: prior do time com 35%", () => {
  const r = calibrarLambdaComXg(0.4, { xgTimeJogo: 2.0, shareJogador: 0.5 });
  assert.strictEqual(r.fonte, "xg_time");
  assert.strictEqual(r.aplicado, true);
  assert.ok(perto(r.lambda, 0.35 * 1.0 + 0.65 * 0.4), `veio ${r.lambda}`);
});

t("SEM xG nenhum: devolve a média do jogador e diz que não estimou", () => {
  for (const ctx of [null, undefined, {}, { xgJogadorJogo: null }, { xgTimeJogo: 2.0 }]) {
    const r = calibrarLambdaComXg(0.4, ctx);
    assert.strictEqual(r.lambda, 0.4);
    assert.strictEqual(r.fonte, "media_jogador");
    assert.strictEqual(r.aplicado, false);
    assert.ok(/média observada/i.test(r.motivo));
  }
});

t("xG do time sem share não é usado (não dá para repartir)", () => {
  const r = calibrarLambdaComXg(0.4, { xgTimeJogo: 2.0 });
  assert.strictEqual(r.fonte, "media_jogador");
  assert.strictEqual(r.lambda, 0.4);
});

t("share fora de 0..1 é recusado, não corrigido no chute", () => {
  for (const share of [0, -0.2, 1.4, NaN]) {
    const r = calibrarLambdaComXg(0.4, { xgTimeJogo: 2.0, shareJogador: share });
    assert.strictEqual(r.fonte, "media_jogador");
  }
});

t("xG absurdo é limitado pelo teto (reserva não vira artilheiro)", () => {
  const r = calibrarLambdaComXg(0.2, { xgJogadorJogo: 99 });
  assert.ok(r.lambda <= 0.2 * TETO_XG_SOBRE_MEDIA + 1e-9, `veio ${r.lambda}`);
});

t("xG negativo ou NaN é ignorado", () => {
  for (const xg of [-1, NaN, Infinity]) {
    const r = calibrarLambdaComXg(0.4, { xgJogadorJogo: xg });
    assert.strictEqual(r.fonte, "media_jogador");
  }
});

t("média zero mantém tudo em zero (não divide por zero)", () => {
  const r = calibrarLambdaComXg(0, { xgJogadorJogo: 0.5 });
  assert.strictEqual(r.lambda, 0);
});

t("média inválida devolve 0 com motivo", () => {
  const r = calibrarLambdaComXg(NaN, { xgJogadorJogo: 0.5 });
  assert.strictEqual(r.lambda, 0);
  assert.strictEqual(r.fonte, "media_jogador");
});

/* ---------------- 2. integração com calcularProp ---------------- */
const jogo = (gols, chutesNoGol = 1) => ({ gols, chutesNoGol, finalizacoes: 2, assistencias: 0, cartoes: 0 });
const atacante = {
  id: "home-9",
  nome: "Camisa 9",
  time: "Casa",
  lado: "home",
  posicao: "F",
  jogos: [jogo(0), jogo(1), jogo(0), jogo(1), jogo(0)],
};
const mercadoGols = MERCADOS.find((m) => m.stat === "gols");
const mercadoCartoes = MERCADOS.find((m) => m.stat === "cartoes");

t("sem xG o prop é exatamente o de antes", () => {
  const antes = calcularProp(atacante, mercadoGols);
  const comCtxVazio = calcularProp(atacante, mercadoGols, [], null);
  assert.ok(antes && comCtxVazio);
  assert.strictEqual(antes.probOver, comCtxVazio.probOver);
  assert.strictEqual(antes.lambda, comCtxVazio.lambda);
  assert.strictEqual(antes.lambdaCalibradoAplicado, false);
  assert.strictEqual(antes.fonteLambda, "media_jogador");
});

t("xG individual alto sobe a probabilidade de gol", () => {
  const sem = calcularProp(atacante, mercadoGols);
  const com = calcularProp(atacante, mercadoGols, [], { xgJogadorJogo: 1.2 });
  assert.ok(sem && com);
  assert.strictEqual(com.fonteLambda, "xg_individual");
  assert.strictEqual(com.lambdaCalibradoAplicado, true);
  assert.ok(com.lambdaCalibrado > sem.lambdaCalibrado, `λ ${sem.lambdaCalibrado} → ${com.lambdaCalibrado}`);
  assert.ok(com.probOver > sem.probOver, "probOver precisa acompanhar o λ");
  assert.ok(Math.abs(com.probOver + com.probUnder - 1) < 1e-9, "Over + Under = 1");
});

t("xG individual baixo derruba a probabilidade", () => {
  const sem = calcularProp(atacante, mercadoGols);
  const com = calcularProp(atacante, mercadoGols, [], { xgJogadorJogo: 0.01 });
  assert.ok(com.probOver < sem.probOver);
});

t("cartões NÃO usam xG (o mercado não é explicado por xG)", () => {
  const sem = calcularProp(atacante, mercadoCartoes);
  const com = calcularProp(atacante, mercadoCartoes, [], { xgJogadorJogo: 3 });
  assert.ok(sem && com);
  assert.strictEqual(com.lambdaCalibradoAplicado, false);
  assert.strictEqual(com.probOver, sem.probOver);
  assert.ok(/não é explicado por xG/.test(com.lambdaMotivo));
});

t("só gols, finalizações e chutes ao alvo são calibráveis", () => {
  assert.deepStrictEqual([...MERCADOS_CALIBRAVEIS].sort(), ["chutesNoGol", "finalizacoes", "gols"]);
});

t("o prop publica de onde veio o λ", () => {
  const p = calcularProp(atacante, mercadoGols, [], { xgTimeJogo: 1.6, shareJogador: 0.3 });
  assert.ok(p);
  assert.strictEqual(p.fonteLambda, "xg_time");
  assert.ok(p.lambdaMotivo.length > 10);
  assert.strictEqual(p.lambdaCalibrado, +(p.lambdaCalibrado).toFixed(3));
});

console.log(`\n✅ propsXg: ${ok} asserção(ões) verde(s)`);
