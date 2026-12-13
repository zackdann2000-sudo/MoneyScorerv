/**
 * Testes do Fator Fadiga (`lib/fadigaCalendario`).
 *
 * O que este arquivo prova:
 *  1. Descanso é contado em dias inteiros a partir da data do último jogo.
 *  2. Menos de 4 dias → −5% no próprio ataque e +5% no λ do adversário.
 *  3. Sem data (ou data futura) → fator 1,00 e NENHUM aviso.
 *  4. Fadiga dos dois lados se cancela (0,95 × 1,05 ≈ 1,00).
 *  5. O motor (`runModel`) realmente aplica o fator ao λ e publica o aviso.
 */
const assert = require("assert");
const {
  diasDeDescanso,
  descansoDoLado,
  ajusteDeFadiga,
  DIAS_DESCANSO_MINIMO,
  PENALIDADE_ATAQUE_CANSADO,
  BONUS_DEFESA_ADVERSARIA,
} = require("./fadigaCalendario.js");
const { runModel } = require("./model.js");

const r4 = (v) => Math.round(v * 10000) / 10000;

/* ---------------- dias de descanso ---------------- */

// 3 dias exatos, independente do fuso em que o teste roda
assert.strictEqual(diasDeDescanso("2026-05-01T12:00:00Z", "2026-05-04T12:00:00Z"), 3);
assert.strictEqual(diasDeDescanso("2026-05-01T12:00:00Z", "2026-05-04T11:00:00Z"), 2, "23h a menos não é 3 dias");
assert.strictEqual(diasDeDescanso(new Date("2026-05-01T00:00:00Z"), new Date("2026-05-10T00:00:00Z")), 9);

// dado que não dá para datar → null (e não "0 dias de descanso")
for (const entrada of [null, undefined, "", "sem-data", {}]) {
  assert.strictEqual(diasDeDescanso(entrada, "2026-05-10T00:00:00Z"), null, `entrada ${JSON.stringify(entrada)}`);
}
// data futura: o jogo ainda não aconteceu — não é descanso
assert.strictEqual(diasDeDescanso("2026-05-20T00:00:00Z", "2026-05-10T00:00:00Z"), null);

/* ---------------- regra por lado ---------------- */

const cansado = descansoDoLado("Casa", "2026-05-01T12:00:00Z", "2026-05-04T12:00:00Z");
assert.strictEqual(cansado.cansado, true);
assert.strictEqual(cansado.dias, 3);
assert.strictEqual(cansado.fatorAtaque, PENALIDADE_ATAQUE_CANSADO);
assert.strictEqual(cansado.fatorDefesa, BONUS_DEFESA_ADVERSARIA);

// 4 dias é o limite: já é descanso suficiente
const limite = descansoDoLado("Casa", "2026-05-01T12:00:00Z", "2026-05-05T12:00:00Z");
assert.strictEqual(limite.cansado, false);
assert.strictEqual(limite.fatorAtaque, 1);
assert.strictEqual(DIAS_DESCANSO_MINIMO, 4);

// sem data → não cansado, e NENHUM aviso
const semData = descansoDoLado("Casa", null, "2026-05-04T12:00:00Z");
assert.strictEqual(semData.cansado, false);
assert.strictEqual(semData.dias, null);

/* ---------------- ajuste dos dois lados ---------------- */

// só o mandante cansado: ataque da casa −5%, λ do visitante +5%
const umSo = ajusteDeFadiga(
  { time: "Flamengo", ultimoJogo: "2026-05-01T12:00:00Z" },
  { time: "Palmeiras", ultimoJogo: "2026-04-25T12:00:00Z" },
  "2026-05-04T12:00:00Z",
);
assert.strictEqual(umSo.aplicado, true);
assert.strictEqual(umSo.fatorCasa, PENALIDADE_ATAQUE_CANSADO);
assert.strictEqual(umSo.fatorFora, BONUS_DEFESA_ADVERSARIA);
assert.strictEqual(umSo.avisos.length, 1);
assert.ok(/Fator Fadiga Aplicado: Flamengo com 3 dias de descanso/.test(umSo.avisos[0]), umSo.avisos[0]);

// os dois cansados: os efeitos se cancelam quase exatamente
const dois = ajusteDeFadiga(
  { time: "A", ultimoJogo: "2026-05-02T12:00:00Z" },
  { time: "B", ultimoJogo: "2026-05-03T12:00:00Z" },
  "2026-05-04T12:00:00Z",
);
assert.strictEqual(r4(dois.fatorCasa), r4(0.95 * 1.05));
assert.strictEqual(r4(dois.fatorFora), r4(0.95 * 1.05));
assert.ok(Math.abs(dois.fatorCasa - 1) < 0.01, "fadiga simétrica não pode virar vantagem");
assert.strictEqual(dois.avisos.length, 2);

// nenhum cansado → neutro e sem aviso
const nenhum = ajusteDeFadiga(
  { time: "A", ultimoJogo: "2026-04-01T12:00:00Z" },
  { time: "B", ultimoJogo: "2026-04-02T12:00:00Z" },
  "2026-05-04T12:00:00Z",
);
assert.strictEqual(nenhum.aplicado, false);
assert.strictEqual(nenhum.fatorCasa, 1);
assert.strictEqual(nenhum.fatorFora, 1);
assert.strictEqual(nenhum.aviso, null);

/* ---------------- integração com o motor ---------------- */

let seq = 0;
const jogo = (gf, ga, home, date) => ({
  id: `g${++seq}`,
  date,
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

/* Histórico com o último jogo do mandante em 01/05 e o do visitante em 20/04:
   assim só a casa entra na regra (fadiga dos dois lados se cancela, de propósito). */
const historico = () => {
  seq = 0;
  const casa = [3, 2, 2, 1, 2, 3, 1, 2, 2, 1].map((g) => jogo(g, 1, true, "2026-05-01"));
  const fora = [1, 1, 0, 1, 2, 0, 1, 1, 0, 2].map((g, i) => jogo(g, 1, false, i < 3 ? "2026-04-20" : "2026-04-10"));
  return { casa, fora };
};

const descansado = historico();
const base = runModel("Casa", "Fora", descansado.casa, descansado.fora, 2.65, undefined, null, undefined, null, {
  dataJogo: "2026-05-11",
});
assert.strictEqual(base.fadiga, null, "10 dias de descanso não podem gerar ajuste");

const desgastado = historico();
const comFadiga = runModel("Casa", "Fora", desgastado.casa, desgastado.fora, 2.65, undefined, null, undefined, null, {
  dataJogo: "2026-05-04",
});
assert.ok(comFadiga.fadiga, "3 dias de descanso precisam aparecer no resultado");
assert.strictEqual(comFadiga.fadiga.casa.dias, 3);
assert.ok(
  comFadiga.lambdaHome < base.lambdaHome,
  `λ da casa deve cair (descansado ${base.lambdaHome} · cansado ${comFadiga.lambdaHome})`,
);
assert.ok(
  comFadiga.lambdaAway > base.lambdaAway,
  `λ do visitante deve subir (${base.lambdaAway} → ${comFadiga.lambdaAway})`,
);
assert.ok(
  comFadiga.factors.some((f) => /Fator Fadiga Aplicado/.test(f)),
  "o motivo congelado precisa registrar o ajuste",
);

/* ---------------- blindagem de bordas ---------------- */

// epochs numéricos não positivos não são datas válidas
for (const ruim of [0, -1, -86400, Number.NaN, Number.POSITIVE_INFINITY]) {
  assert.strictEqual(diasDeDescanso(ruim, "2026-05-10T00:00:00Z"), null, `epoch inválido ${ruim}`);
}

// data civil sem hora (YYYY-MM-DD) vs timestamp com hora: compara dias UTC sem perder 1 dia
assert.strictEqual(diasDeDescanso("2026-05-01T21:00:00Z", "2026-05-05"), 4);
assert.strictEqual(diasDeDescanso("2026-05-01", "2026-05-04T02:00:00Z"), 3);

// dataJogo vazia/inválida faz fallback para opcoesDecaimento.agora em runModel
const dataInvalida = historico();
const comFallbackAgora = runModel("Casa", "Fora", dataInvalida.casa, dataInvalida.fora, 2.65, undefined, null, { agora: "2026-05-04" }, null, {
  dataJogo: "",
});
assert.ok(comFallbackAgora.fadiga, "dataJogo vazia deve cair para opcoesDecaimento.agora");
assert.strictEqual(comFallbackAgora.fadiga.casa.dias, 3);

// jogo futuro no histórico não deve mascarar o jogo recente anterior à partida
const comJogoFuturo = historico();
comJogoFuturo.casa.unshift(jogo(1, 0, true, "2099-01-01"));
const semMascara = runModel("Casa", "Fora", comJogoFuturo.casa, comJogoFuturo.fora, 2.65, undefined, null, undefined, null, {
  dataJogo: "2026-05-04",
});
assert.ok(semMascara.fadiga, "jogo futuro no histórico não pode esconder o último jogo real");
assert.strictEqual(semMascara.fadiga.casa.dias, 3);

// fatores sempre finitos e positivos mesmo se referencia vier vazia/inválida
const refInvalida = ajusteDeFadiga(
  { time: "A", ultimoJogo: "2026-05-01" },
  { time: "B", ultimoJogo: "2026-05-01" },
  "",
);
assert.ok(Number.isFinite(refInvalida.fatorCasa) && refInvalida.fatorCasa > 0);
assert.ok(Number.isFinite(refInvalida.fatorFora) && refInvalida.fatorFora > 0);

console.log("fadigaCalendario: ok");
