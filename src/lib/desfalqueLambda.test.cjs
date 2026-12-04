/**
 * Testes do peso do desfalque no λ (`lib/desfalqueLambda`).
 *
 * O que este arquivo prova:
 *  1. Sem desfalque publicado, nada muda (fator 1,00 e nenhum aviso).
 *  2. Jogador sem estatística → redução genérica de 5% e `medido: false`.
 *  3. Jogador com estatística → redução proporcional, até o teto por jogador.
 *  4. Teto por lado: muitos desfalques não derrubam o ataque além de 18%.
 *  5. O motor (`runModel`) realmente aplica o fator ao λ de ataque.
 */
const assert = require("assert");
const {
  ajusteDeDesfalques,
  reducaoDoJogador,
  DESFALQUE_GENERICO,
  DESFALQUE_TETO_JOGADOR,
  DESFALQUE_TETO_LADO,
  PARTICIPACOES_DECISIVAS,
} = require("./desfalqueLambda.js");
const { runModel } = require("./model.js");

const r4 = (v) => Math.round(v * 10000) / 10000;

/* ---------------- redução por jogador ---------------- */

// sem nenhum dado do jogador → genérica, e o selo diz que é genérica
const generico = reducaoDoJogador({ jogador: "Zé", lado: "casa" });
assert.strictEqual(generico.reducao, DESFALQUE_GENERICO);
assert.strictEqual(generico.medido, false);
assert.strictEqual(generico.participacoes, 0);

// dado zerado é dado: jogador sem participação em gol não mexe no ataque
const zero = reducaoDoJogador({ jogador: "Zé", lado: "casa", gols: 0, assistencias: 0 });
assert.strictEqual(zero.reducao, 0);
assert.strictEqual(zero.medido, true);

// proporcional: teto do jogador nas participações decisivas, metade na metade
const decisivo = reducaoDoJogador({ jogador: "A", lado: "casa", gols: 6, assistencias: 2 });
assert.strictEqual(decisivo.participacoes, 8);
assert.strictEqual(r4(decisivo.reducao), r4(DESFALQUE_TETO_JOGADOR));
assert.strictEqual(decisivo.medido, true);

const metade = reducaoDoJogador({ jogador: "B", lado: "casa", gols: 3, assistencias: 1 });
assert.strictEqual(metade.participacoes, 4);
assert.strictEqual(r4(metade.reducao), r4(DESFALQUE_TETO_JOGADOR / 2));

const umGol = reducaoDoJogador({ jogador: "C", lado: "casa", gols: 1, assistencias: 0 });
assert.strictEqual(r4(umGol.reducao), r4(DESFALQUE_TETO_JOGADOR / PARTICIPACOES_DECISIVAS));

// acima das participações decisivas não passa do teto
const monstro = reducaoDoJogador({ jogador: "D", lado: "casa", gols: 30, assistencias: 20 });
assert.strictEqual(r4(monstro.reducao), r4(DESFALQUE_TETO_JOGADOR));

// estatística em string (o banco às vezes devolve assim) não quebra
const texto = reducaoDoJogador({ jogador: "E", lado: "casa", gols: "4", assistencias: "4" });
assert.strictEqual(texto.participacoes, 8);

/* ---------------- ajuste por lado ---------------- */

// lista vazia / nula / lixo → neutro, sem aviso
for (const entrada of [[], null, undefined, [null, {}, { jogador: "   " }]]) {
  const aj = ajusteDeDesfalques(entrada);
  assert.strictEqual(aj.fatorCasa, 1, `entrada ${JSON.stringify(entrada)} deve ser neutra`);
  assert.strictEqual(aj.fatorFora, 1);
  assert.strictEqual(aj.aviso, null);
  assert.deepStrictEqual(aj.impactos, []);
  assert.strictEqual(aj.detalheCasa, null);
}

// um desfalque genérico de cada lado: 5% de ataque a menos em cada
const dois = ajusteDeDesfalques([
  { jogador: "Titular da casa", lado: "casa" },
  { jogador: "Titular de fora", lado: "fora" },
]);
assert.strictEqual(dois.fatorCasa, 0.95);
assert.strictEqual(dois.fatorFora, 0.95);
assert.ok(dois.aviso && /genérica/.test(dois.aviso), "aviso precisa dizer que a redução é genérica");
assert.ok(dois.detalheCasa && dois.detalheCasa.includes("Titular da casa"));

// teto por lado: 6 desfalques genéricos (30%) cortam em 18%
const muitos = ajusteDeDesfalques(
  Array.from({ length: 6 }, (_, i) => ({ jogador: `Fora ${i}`, lado: "casa" })),
);
assert.strictEqual(muitos.fatorCasa, +(1 - DESFALQUE_TETO_LADO).toFixed(4));
assert.ok(/Teto de/.test(muitos.aviso), "aviso precisa declarar o teto aplicado");

// o mesmo jogador repetido (dois snapshots do fornecedor) conta uma vez só
const repetido = ajusteDeDesfalques([
  { jogador: "Carlos", lado: "casa", gols: 5 },
  { jogador: "carlos", lado: "casa", gols: 5 },
]);
assert.strictEqual(repetido.impactos.length, 1);

// lado inválido cai para "casa" (nunca some o desfalque)
const ladoEstranho = ajusteDeDesfalques([{ jogador: "X", lado: "banco", gols: 8 }]);
assert.strictEqual(ladoEstranho.fatorCasa, 0.9);
assert.strictEqual(ladoEstranho.fatorFora, 1);

/* ---------------- integração com o motor ---------------- */

let seq = 0;
const jogo = (gf, ga, home) => ({
  id: `g${++seq}`,
  date: "2026-05-01",
  league: "bra.1",
  home,
  gf,
  ga,
  res: gf > ga ? "V" : gf === ga ? "E" : "D",
  xgEst: gf,
  oppXgEst: ga,
  xgF: null,
  xgA: null,
  corners: 5,
  oppCorners: 5,
  yellow: 1,
  red: 0,
  oppYellow: 1,
  fouls: 12,
  oppFouls: 12,
});

const casa = [3, 2, 2, 1, 2, 3, 1, 2, 2, 1].map((g) => jogo(g, 1, true));
const fora = [1, 1, 0, 1, 2, 0, 1, 1, 0, 2].map((g) => jogo(g, 1, false));

const sem = runModel("Casa", "Fora", casa, fora, 2.65);
assert.strictEqual(sem.desfalques, null, "sem lista de desfalques o resultado não carrega ajuste");

const com = runModel("Casa", "Fora", casa, fora, 2.65, undefined, [
  { jogador: "Artilheiro", lado: "casa", gols: 8, assistencias: 4 },
]);
assert.ok(com.desfalques, "com desfalque o ajuste aparece no resultado");
// artilheiro com 12 participações → teto de 10% no λ de ataque da casa
assert.strictEqual(com.desfalques.fatorCasa, 0.9);
assert.strictEqual(com.desfalques.fatorFora, 1);
assert.ok(
  com.lambdaHome < sem.lambdaHome,
  `λ da casa deve cair (sem ${sem.lambdaHome} · com ${com.lambdaHome})`,
);
assert.strictEqual(com.lambdaAway, sem.lambdaAway, "o lado sem desfalque não pode se mexer");
// e a probabilidade do mandante não pode subir quando o ataque dele encolhe
assert.ok(com.probs.home <= sem.probs.home + 1e-9, "P(casa) não pode subir com ataque reduzido");
assert.ok(
  com.factors.some((f) => /Desfalques ajustaram/.test(f)),
  "o motivo congelado precisa registrar o ajuste",
);

// desfalque sem estatística: λ cai 5%, e a frase diz que é genérica
const gen = runModel("Casa", "Fora", casa, fora, 2.65, undefined, [{ jogador: "Zagueiro", lado: "casa" }]);
assert.ok(Math.abs(gen.lambdaHome - +(sem.lambdaHome * 0.95).toFixed(2)) < 0.02);
assert.ok(gen.desfalques.aviso.includes("genérica"));

console.log("desfalqueLambda: ok");
