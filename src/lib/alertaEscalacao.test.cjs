/**
 * Testes do alerta de escalação de risco.
 *
 * Roda sem rede e sem banco: `./scripts/unit-tests.sh escalacao`.
 *
 * O que estes testes protegem é a Regra de Ouro — sem dado de escalação, sem
 * alerta. Falso positivo aqui é pior que ausência: o selo diz ao usuário que um
 * jogador não joga, e ele vai apostar com base nisso.
 */
const assert = require("node:assert/strict");
const { alertasDeEscalacao, alertaPrincipal, alertasDeDesfalques, mesclarAlertas } = require("./alertaEscalacao.js");

let ok = 0;
const t = (nome, fn) => {
  try {
    fn();
    ok++;
    console.log(`  ✓ ${nome}`);
  } catch (e) {
    console.error(`  ✗ ${nome}\n    ${e.message}`);
    process.exitCode = 1;
  }
};

const fator = (over = {}) => ({
  side: "Home",
  factorType: "MissingKeyPlayerAbsent",
  impact: -0.18,
  weight: 0.9,
  context: { playerName: "Arrascaeta", goals: 9, assists: 7, status: "absent" },
  ...over,
});

console.log("alertasDeEscalacao · porta de entrada");

t("sem fatores → nenhum alerta", () => {
  assert.deepEqual(alertasDeEscalacao(null), []);
  assert.deepEqual(alertasDeEscalacao(undefined), []);
  assert.deepEqual(alertasDeEscalacao([]), []);
});

t("fatores que não são de escalação são ignorados", () => {
  const fs = [
    fator({ factorType: "StrongRecentForm" }),
    fator({ factorType: "StandingsAdvantage" }),
    fator({ factorType: "SignificantSquadWeakening" }),
  ];
  assert.deepEqual(alertasDeEscalacao(fs), []);
});

t("desfalque sem nome no contexto não vira alerta (Regra de Ouro)", () => {
  assert.deepEqual(alertasDeEscalacao([fator({ context: { goals: 9, assists: 7 } })]), []);
  assert.deepEqual(alertasDeEscalacao([fator({ context: { playerName: "   " } })]), []);
  assert.deepEqual(alertasDeEscalacao([fator({ context: null })]), []);
  assert.deepEqual(alertasDeEscalacao([fator({ context: { playerName: 42 } })]), []);
});

console.log("alertasDeEscalacao · o selo");

t("desfalque confirmado vira selo com o nome", () => {
  const [a] = alertasDeEscalacao([fator()]);
  assert.equal(a.jogador, "Arrascaeta");
  assert.equal(a.situacao, "fora");
  assert.match(a.texto, /^Alerta de Escalação: Arrascaeta fora$/);
  assert.equal(a.lado, "casa");
});

t("jogador no banco não é escrito como 'fora'", () => {
  const [a] = alertasDeEscalacao([fator({ factorType: "MissingKeyPlayerBench", context: { playerName: "Pedro", goals: 4, assists: 1, status: "bench" } })]);
  assert.equal(a.situacao, "banco");
  assert.match(a.texto, /começa no banco/);
});

t("lado Away vira 'fora' do confronto", () => {
  const [a] = alertasDeEscalacao([fator({ side: "Away" })]);
  assert.equal(a.lado, "fora");
});

t("detalhe cita a produção da temporada", () => {
  const [a] = alertasDeEscalacao([fator()]);
  assert.match(a.detalhe, /9 gols e 7 assistências na temporada/);
});

t("impacto no xG usa a mesma conta do fatoresPorLado", () => {
  /* Um fator só, peso 0.9: Σ pesos = max(1, 0.9) = 1 → 0.18 × 0.9 / 1 = 16.2% */
  const [a] = alertasDeEscalacao([fator()]);
  assert.equal(a.impactoPct, 16.2);
  assert.match(a.detalhe, /16,2%/);
});

t("impacto é dividido pela soma dos pesos do MESMO lado", () => {
  const fs = [
    fator(),
    fator({ factorType: "StrongRecentForm", impact: 0.1, weight: 0.9 }),
  ];
  const [a] = alertasDeEscalacao(fs);
  assert.equal(a.impactoPct, 9); // 0.18 × 0.9 / (0.9 + 0.9) = 0,09 → 9%
});

console.log("alertasDeEscalacao · gravidade e ordem");

t("craque com volume de gols é gravidade alta", () => {
  const [a] = alertasDeEscalacao([fator()]);
  assert.equal(a.gravidade, "alta");
});

t("reserva com pouco volume fica em gravidade média", () => {
  const [a] = alertasDeEscalacao([fator({ context: { playerName: "Reserva", goals: 1, assists: 0, status: "absent" } })]);
  assert.equal(a.gravidade, "media");
});

t("o mais grave vem primeiro (Home e Away misturados)", () => {
  const fs = [
    fator({ side: "Home", context: { playerName: "Reserva", goals: 1, assists: 0, status: "absent" } }),
    fator({ side: "Away", context: { playerName: "Craque", goals: 12, assists: 6, status: "absent" } }),
  ];
  const lista = alertasDeEscalacao(fs);
  assert.equal(lista.length, 2);
  assert.equal(lista[0].jogador, "Craque");
});

t("nome repetido no mesmo lado entra uma vez só (maior impacto)", () => {
  /* Σ pesos = 1.8 → -0.1 vira 5% e -0.2 vira 10%; fica o de 10%. */
  const fs = [
    fator({ impact: -0.1 }),
    fator({ impact: -0.2 }),
  ];
  const lista = alertasDeEscalacao(fs);
  assert.equal(lista.length, 1);
  assert.equal(lista[0].impactoPct, 10);
});

t("mesmo nome em lados diferentes são dois alertas", () => {
  const fs = [fator({ side: "Home" }), fator({ side: "Away" })];
  assert.equal(alertasDeEscalacao(fs).length, 2);
});

console.log("alertaPrincipal");

t("devolve o topo da lista", () => {
  const fs = [
    fator({ side: "Home", context: { playerName: "Reserva", goals: 0, assists: 1, status: "absent" } }),
    fator({ side: "Away", context: { playerName: "Craque", goals: 12, assists: 6, status: "absent" } }),
  ];
  assert.equal(alertaPrincipal(fs).jogador, "Craque");
});

t("sem dado → null (nunca um alerta vazio)", () => {
  assert.equal(alertaPrincipal([]), null);
  assert.equal(alertaPrincipal(null), null);
});

console.log("alertasDeDesfalques · lista `sidelined` do fornecedor");

t("lista vazia ou ausente → nenhum alerta", () => {
  assert.deepEqual(alertasDeDesfalques([]), []);
  assert.deepEqual(alertasDeDesfalques(null), []);
  assert.deepEqual(alertasDeDesfalques(undefined), []);
});

t("desfalque sem nome não vira alerta", () => {
  assert.deepEqual(alertasDeDesfalques([{ jogador: "  ", lado: "casa" }]), []);
  assert.deepEqual(alertasDeDesfalques([{ jogador: null, lado: "casa" }]), []);
});

t("desfalque com nome vira selo, com o motivo quando existe", () => {
  const [a] = alertasDeDesfalques([{ jogador: "Arrascaeta", lado: "casa", motivo: "Knock" }]);
  assert.equal(a.texto, "Alerta de Escalação: Arrascaeta fora");
  assert.match(a.detalhe, /Knock/);
  assert.equal(a.lado, "casa");
});

t("sem estatística a gravidade fica média, sem inventar produção", () => {
  const [a] = alertasDeDesfalques([{ jogador: "X", lado: "fora" }]);
  assert.equal(a.gravidade, "media");
  assert.doesNotMatch(a.detalhe, /gol/);
});

t("com produção alta a gravidade sobe para alta", () => {
  const [a] = alertasDeDesfalques([{ jogador: "Craque", lado: "casa", gols: 9, assistencias: 7 }]);
  assert.equal(a.gravidade, "alta");
  assert.match(a.detalhe, /9 gols e 7 assistências na temporada/);
});

console.log("mesclarAlertas · as duas fontes juntas");

t("mesmo jogador nas duas fontes entra uma vez só", () => {
  const daLista = alertasDeDesfalques([{ jogador: "Arrascaeta", lado: "casa", gols: 9, assistencias: 7 }]);
  const doMotor = alertasDeEscalacao([fator()]);
  const juntos = mesclarAlertas(daLista, doMotor);
  assert.equal(juntos.length, 1);
  assert.equal(juntos[0].jogador, "Arrascaeta");
  assert.equal(juntos[0].impactoPct, 16.2); // ficou a versão com peso no xG
});

t("fontes diferentes somam", () => {
  const daLista = alertasDeDesfalques([{ jogador: "Lateral", lado: "fora" }]);
  const doMotor = alertasDeEscalacao([fator()]);
  assert.equal(mesclarAlertas(daLista, doMotor).length, 2);
});

t("nenhuma das duas fontes → lista vazia (Regra de Ouro)", () => {
  assert.deepEqual(mesclarAlertas([], [], null, undefined), []);
});

t("mesmo nome em lados opostos não é duplicata", () => {
  const a = alertasDeDesfalques([{ jogador: "Silva", lado: "casa" }]);
  const b = alertasDeDesfalques([{ jogador: "Silva", lado: "fora" }]);
  assert.equal(mesclarAlertas(a, b).length, 2);
});

console.log(`\n${ok} asserção(ões) verde(s)`);
