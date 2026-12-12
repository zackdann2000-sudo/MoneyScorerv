/**
 * xAG e passes progressivos (FBref) dentro do motor de Player Props.
 *
 * Cobre o que `propsXg.test.cjs` não cobre: assistências calibradas por xAG,
 * passes certos ajustados pelo volume progressivo e o caminho `ctxDe` do
 * `montarCards` (o que a rota usa de verdade).
 */
const assert = require("assert");
const { calcularProp, montarCards, MERCADOS } = require("./playerPropsEngine.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

const jogo = (assistencias, passesCertos) => ({ gols: 0, assistencias, passesCertos, cartoes: 0 });
const meia = {
  id: "home-10",
  nome: "Camisa 10",
  time: "Casa",
  lado: "home",
  posicao: "M",
  jogos: [jogo(0, 40), jogo(1, 50), jogo(0, 45), jogo(1, 55), jogo(0, 42)],
};
const atacante = {
  id: "home-9",
  nome: "Camisa 9",
  time: "Casa",
  lado: "home",
  posicao: "F",
  jogos: [jogo(0, 10), jogo(0, 12), jogo(1, 11), jogo(0, 9), jogo(0, 13)],
};

const mercadoAssist = MERCADOS.find((m) => m.stat === "assistencias");
const mercadoPasses = MERCADOS.find((m) => m.stat === "passesCertos");
const mercadoGols = MERCADOS.find((m) => m.stat === "gols");

t("sem xAG nada muda e o motivo diz que não havia dado", () => {
  const p = calcularProp(meia, mercadoAssist);
  assert.ok(p);
  assert.strictEqual(p.fonteLambda, "media_jogador");
  assert.strictEqual(p.lambdaCalibradoAplicado, false);
  assert.ok(/Sem xAG/.test(p.lambdaMotivo));
});

t("xAG alto sobe o λ de assistências e aparece na fonte", () => {
  const sem = calcularProp(meia, mercadoAssist);
  const com = calcularProp(meia, mercadoAssist, [], { xagJogadorJogo: 0.9 });
  assert.ok(sem && com);
  assert.strictEqual(com.fonteLambda, "xag_individual");
  assert.strictEqual(com.lambdaCalibradoAplicado, true);
  assert.ok(com.lambdaCalibrado > sem.lambdaCalibrado, `λ ${sem.lambdaCalibrado} → ${com.lambdaCalibrado}`);
  assert.ok(com.probOver > sem.probOver);
});

t("xAG baixo derruba o λ de assistências", () => {
  const sem = calcularProp(meia, mercadoAssist);
  const com = calcularProp(meia, mercadoAssist, [], { xagJogadorJogo: 0.001 });
  assert.ok(com.lambdaCalibrado < sem.lambdaCalibrado);
});

t("xAG não é usado em gols (o mercado tem métrica própria: xG)", () => {
  const sem = calcularProp(atacante, mercadoGols);
  const com = calcularProp(atacante, mercadoGols, [], { xagJogadorJogo: 3 });
  assert.ok(sem && com);
  assert.strictEqual(com.lambdaCalibrado, sem.lambdaCalibrado);
});

t("passes progressivos movem o λ de passes certos, de forma limitada", () => {
  const sem = calcularProp(meia, mercadoPasses);
  const alto = calcularProp(meia, mercadoPasses, [], { progPasses90: 400 });
  const baixo = calcularProp(meia, mercadoPasses, [], { progPasses90: 0.01 });
  assert.ok(sem && alto && baixo);
  assert.strictEqual(alto.fonteLambda, "progressao");
  assert.ok(alto.lambdaCalibrado > sem.lambdaCalibrado);
  assert.ok(baixo.lambdaCalibrado < sem.lambdaCalibrado);
  assert.ok(alto.lambdaCalibrado <= sem.lambdaCalibrado * 1.15 + 1e-3, "o teto de +15% vale no λ publicado");
  assert.ok(baixo.lambdaCalibrado >= sem.lambdaCalibrado * 0.85 - 1e-3, "o piso de -15% vale no λ publicado");
});

t("sem progressivos, passes certos ficam na média", () => {
  const sem = calcularProp(meia, mercadoPasses);
  const comCtx = calcularProp(meia, mercadoPasses, [], { progPasses90: null });
  assert.strictEqual(comCtx.lambdaCalibrado, sem.lambdaCalibrado);
  assert.strictEqual(comCtx.lambdaCalibradoAplicado, false);
});

t("montarCards repassa o ctxDe para cada jogador", () => {
  const semCtx = montarCards([meia, atacante], {}, 3);
  const comCtx = montarCards([meia, atacante], {}, 3, (j) =>
    j.id === "home-10" ? { xagJogadorJogo: 0.9, progPasses90: 40 } : null,
  );
  const lambdaAssist = (cards) =>
    cards.find((c) => c.mercado.stat === "assistencias")?.top.find((p) => p.jogadorId === "home-10")
      ?.lambdaCalibrado;
  const a = lambdaAssist(semCtx);
  const b = lambdaAssist(comCtx);
  assert.ok(a != null && b != null, "o card de assistências precisa existir nos dois casos");
  assert.ok(b > a, `λ deveria subir com xAG: ${a} → ${b}`);
});

t("ctxDe que devolve null não quebra o card (jogador fora do dataset)", () => {
  const cards = montarCards([meia], {}, 3, () => null);
  assert.ok(cards.length > 0);
  for (const c of cards) for (const p of c.top) assert.strictEqual(p.lambdaCalibradoAplicado, false);
});

console.log(`\n✅ propsCriacao: ${ok} asserção(ões) verde(s)`);
