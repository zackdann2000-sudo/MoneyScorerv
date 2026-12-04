/**
 * Testes da divergência de mercado (`lib/mercadoDivergencia`) e do efeito dela
 * no TRUST (`lib/valueBet.calcularTrustScore`).
 *
 * A regra que este arquivo protege: odd subindo contra o nosso lado num longshot
 * com EV grande **derruba** o TRUST — e nada mais muda. Sem as duas pontas da
 * mesma casa, não existe leitura de movimento.
 */
const assert = require("assert");
const {
  divergenciaDeMercado,
  DIVERGENCIA_ODD_MIN,
  DIVERGENCIA_EDGE_MIN,
  MOVIMENTO_CONTRA_LEVE,
  MOVIMENTO_CONTRA_FORTE,
  FATOR_CONTRA_LEVE,
  FATOR_CONTRA_FORTE,
} = require("./mercadoDivergencia.js");
const { calcularTrustScore, TRUST_CORTE_BOA } = require("./valueBet.js");

/* ---------------- sem dado: nada acontece ---------------- */

const semDado = divergenciaDeMercado(null, 0.4, 3.0);
assert.strictEqual(semDado.direcao, "sem_dado");
assert.strictEqual(semDado.fator, 1);
assert.strictEqual(semDado.aplicada, false);
assert.strictEqual(semDado.aviso, null);

// falta a abertura: é o caso normal de um pick novo (o ledger ainda não tem linha)
const soAtual = divergenciaDeMercado({ atual: 3.0 }, 0.4, 3.0);
assert.strictEqual(soAtual.direcao, "sem_dado");
assert.strictEqual(soAtual.movimentoPct, null);

// odds inválidas não viram movimento absurdo
for (const abertura of [0, 1, -2, NaN, undefined, "3.0"]) {
  const d = divergenciaDeMercado({ abertura, atual: 3 }, 0.4, 3);
  assert.strictEqual(d.fator, 1, `abertura inválida (${String(abertura)}) não pode mover o TRUST`);
}

// probabilidade inválida também não
assert.strictEqual(divergenciaDeMercado({ abertura: 2.5, atual: 3 }, 0, 3).fator, 1);
assert.strictEqual(divergenciaDeMercado({ abertura: 2.5, atual: 3 }, 1, 3).fator, 1);

/* ---------------- onde a regra NÃO liga ---------------- */

// odd curta: movimento de 20% é ruído de margem, não opinião do mercado
const curta = divergenciaDeMercado({ abertura: 1.5, atual: 1.8 }, 0.55, 1.8);
assert.strictEqual(curta.direcao, "neutra");
assert.strictEqual(curta.fator, 1);
assert.ok(curta.movimentoPct > MOVIMENTO_CONTRA_FORTE, "o movimento foi medido — só não foi lido");
assert.ok(1.8 < DIVERGENCIA_ODD_MIN + 0.01);

// longshot, mas sem divergência de verdade: odd 3.00 com 34% do modelo é edge
// de 0,67 p.p. — não há "EV contra o mercado" para desmentir
const semEdge = divergenciaDeMercado({ abertura: 2.5, atual: 3.0 }, 0.34, 3.0);
assert.strictEqual(semEdge.direcao, "neutra");
assert.strictEqual(semEdge.fator, 1);
assert.ok(0.34 - 1 / 3 < DIVERGENCIA_EDGE_MIN);

/* ---------------- fuga forte e leve ---------------- */

// modelo 45% contra 28,6% implícitos = +16,4 p.p. de edge; odd 2,50 → 3,20 (+28%)
const forte = divergenciaDeMercado({ abertura: 2.5, atual: 3.2 }, 0.45, 3.2);
assert.strictEqual(forte.direcao, "contra");
assert.strictEqual(forte.aplicada, true);
assert.strictEqual(forte.fator, FATOR_CONTRA_FORTE);
assert.strictEqual(forte.movimentoPct, 28);
assert.ok(forte.aviso && /fuga/i.test(forte.aviso), "o aviso precisa nomear a fuga de linha");
assert.ok(forte.aviso.includes("2,50") && forte.aviso.includes("3,20"), "o aviso mostra as duas pontas");

// subiu 8% (entre leve e forte) → desconto leve. Edge = 48% − 37% = 11 p.p.
const leve = divergenciaDeMercado({ abertura: 2.5, atual: 2.7 }, 0.48, 2.7);
assert.strictEqual(leve.direcao, "contra");
assert.strictEqual(leve.fator, FATOR_CONTRA_LEVE);
assert.ok(leve.movimentoPct >= MOVIMENTO_CONTRA_LEVE);

// subiu 5% (< 6%) → dentro do ruído, nada muda (mesmo edge)
const ruido = divergenciaDeMercado({ abertura: 2.5, atual: 2.62 }, 0.5, 2.62);
assert.strictEqual(ruido.direcao, "neutra");
assert.strictEqual(ruido.fator, 1);

/* ---------------- mercado confirmando NÃO premia ---------------- */

const aFavor = divergenciaDeMercado({ abertura: 3.2, atual: 2.7 }, 0.48, 2.7);
assert.strictEqual(aFavor.direcao, "a_favor");
assert.strictEqual(aFavor.fator, 1, "assimetria proposital: confirmar devolve 1,00, não bônus");
assert.ok(aFavor.aviso && /CLV/.test(aFavor.aviso), "quem mede a confirmação é o CLV");

/* ---------------- efeito no TRUST ---------------- */

const base = { prob: 0.45, ev: 16.4, amostra: 10 };

// sem movimento → nota idêntica à de antes da feature
const semMov = calcularTrustScore(base.prob, base.ev, base.amostra);
const semMovAntigo = +(10 * (0.45 * 0 + 0.35 * (16.4 / 25) + 0.2 * 1) * 1 + 0).toFixed(1);
// prob 0.45 fica abaixo do piso de 0,55 → componente de prob = 0
assert.strictEqual(semMov.partes.prob, 0);
assert.strictEqual(semMov.nota, semMovAntigo);
assert.strictEqual(semMov.divergencia, null);

// fuga forte → nota descontada em 35%
const comFuga = calcularTrustScore(base.prob, base.ev, base.amostra, { abertura: 2.5, atual: 3.2 });
assert.ok(comFuga.nota < semMov.nota, `fuga deve reduzir a nota (${comFuga.nota} < ${semMov.nota})`);
assert.ok(Math.abs(comFuga.nota - +(semMov.nota * FATOR_CONTRA_FORTE).toFixed(1)) < 0.11);
assert.strictEqual(comFuga.divergencia.direcao, "contra");
assert.ok(comFuga.rotulo !== "Excelente", "pick em fuga não pode sair como Excelente");

// confirmando o lado → nota igual à sem movimento
const confirma = calcularTrustScore(base.prob, base.ev, base.amostra, { abertura: 3.2, atual: 2.7 });
assert.strictEqual(confirma.nota, semMov.nota);

// rótulo acompanha a queda (não é só cosmético)
const comFugaBoaProb = calcularTrustScore(0.72, 20, 10, { abertura: 2.1, atual: 2.6 });
assert.ok(comFugaBoaProb.nota < TRUST_CORTE_BOA + 4, "nota com fuga não pode colar no teto");

console.log("mercadoDivergencia: ok");
