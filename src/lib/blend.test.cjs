const assert = require("assert");
const {
  pesosDoBlend,
  calcularBlend,
  edgeDepoisDoBlend,
  AMOSTRA_BAIXA,
  AMOSTRA_ALTA,
  PESO_MODELO_BAIXO,
  PESO_MODELO_ALTO,
  PROB_MIN,
  PROB_MAX,
} = require("./blend.js");
const { avaliarOportunidades } = require("./valueBet.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

/* ---------------- 1. pesos por tamanho de amostra ---------------- */
t("as constantes são as da regra (10 / 20 / 40% / 70%)", () => {
  assert.strictEqual(AMOSTRA_BAIXA, 10);
  assert.strictEqual(AMOSTRA_ALTA, 20);
  assert.strictEqual(PESO_MODELO_BAIXO, 0.4);
  assert.strictEqual(PESO_MODELO_ALTO, 0.7);
});

t("amostra curta (n < 10): 40% modelo / 60% mercado", () => {
  for (const n of [1, 3, 9]) {
    const p = pesosDoBlend(n);
    assert.strictEqual(p.modelo, 0.4);
    assert.strictEqual(p.mercado, 0.6);
    assert.strictEqual(p.rotulo, "mercado");
  }
});

t("amostra cheia (n > 20): 70% modelo / 30% mercado", () => {
  for (const n of [21, 40, 200]) {
    const p = pesosDoBlend(n);
    assert.strictEqual(p.modelo, 0.7);
    assert.strictEqual(p.mercado, 0.3);
    assert.strictEqual(p.rotulo, "modelo");
  }
});

t("zona de transição interpola e é monotônica em n", () => {
  const dez = pesosDoBlend(10);
  const quinze = pesosDoBlend(15);
  const vinte = pesosDoBlend(20);
  assert.strictEqual(dez.modelo, 0.4);
  assert.ok(Math.abs(quinze.modelo - 0.55) < 1e-9, `15 jogos → 0.55, veio ${quinze.modelo}`);
  assert.strictEqual(vinte.modelo, 0.7);
  assert.strictEqual(quinze.rotulo, "transicao");
  let anterior = -1;
  for (let n = 1; n <= 40; n++) {
    const m = pesosDoBlend(n).modelo;
    assert.ok(m >= anterior, "o peso do modelo nunca cai quando a amostra cresce");
    anterior = m;
  }
});

t("modelo + mercado sempre somam 1", () => {
  for (let n = 0; n <= 50; n += 3) {
    const p = pesosDoBlend(n);
    assert.ok(Math.abs(p.modelo + p.mercado - 1) < 1e-9);
  }
});

t("amostra inválida devolve a faixa curta com motivo claro", () => {
  for (const n of [null, undefined, NaN, 0, -5]) {
    const p = pesosDoBlend(n);
    assert.strictEqual(p.modelo, 0.4);
    assert.ok(/desconhecid|desconhecida/i.test(p.motivo));
  }
});

/* ---------------- 2. calcularBlend ---------------- */
t("amostra de 6: mercado puxa a probabilidade para baixo", () => {
  const b = calcularBlend(0.7, 0.6, 6);
  assert.strictEqual(b.aplicado, true);
  assert.strictEqual(b.p, 0.64); // 0.4*0.7 + 0.6*0.6
  assert.strictEqual(b.probModelo, 0.7);
  assert.strictEqual(b.probMercado, 0.6);
});

t("amostra de 30: modelo domina", () => {
  const b = calcularBlend(0.7, 0.6, 30);
  assert.strictEqual(b.p, 0.67); // 0.7*0.7 + 0.3*0.6
});

t("sem amostra o blend NÃO se aplica e devolve o modelo", () => {
  for (const n of [null, undefined, NaN]) {
    const b = calcularBlend(0.62, 0.55, n);
    assert.strictEqual(b.aplicado, false);
    assert.strictEqual(b.p, 0.62);
    assert.strictEqual(b.probMercado, null);
  }
});

t("mercado ausente/inválido mantém o modelo", () => {
  for (const m of [null, undefined, NaN, 0, 1, 1.4, -0.2]) {
    const b = calcularBlend(0.62, m, 30);
    assert.strictEqual(b.aplicado, false);
    assert.strictEqual(b.p, 0.62);
  }
});

t("resultado fica dentro de (0,1) mesmo com entradas extremas", () => {
  const alto = calcularBlend(0.9999, 0.9999, 6);
  const baixo = calcularBlend(0.0001, 0.0001, 6);
  assert.ok(alto.p <= PROB_MAX && alto.p > 0);
  assert.ok(baixo.p >= PROB_MIN && baixo.p < 1);
});

t("blend encolhe o edge, nunca infla", () => {
  const edgeModelo = +(0.7 - 0.6).toFixed(4);
  const depoisCurto = edgeDepoisDoBlend(0.7, 0.6, 5);
  const depoisLongo = edgeDepoisDoBlend(0.7, 0.6, 40);
  assert.ok(depoisCurto < edgeModelo && depoisCurto > 0, `curto=${depoisCurto}`);
  assert.ok(depoisLongo < edgeModelo && depoisLongo > depoisCurto, `longo=${depoisLongo}`);
});

t("com probabilidades iguais o blend não move nada", () => {
  assert.strictEqual(calcularBlend(0.6, 0.6, 5).p, 0.6);
  assert.strictEqual(calcularBlend(0.6, 0.6, 40).p, 0.6);
});

/* ---------------- 3. Integração na tela de Oportunidades ---------------- */
const meta = {
  matchId: "42",
  league: "bra.1",
  leagueName: "Brasileirão",
  country: "BRA",
  kickoff: "2026-12-10T23:30:00Z",
  estado: "Agendado",
  state: "pre",
  home: { id: "1", name: "Casa", logo: "" },
  away: { id: "2", name: "Fora", logo: "" },
};
const probs = { home: 0.82, draw: 0.1, away: 0.08, over25: 0.6, under25: 0.4, btts: 0.6 };
const odds = { home: 1.7, draw: 4.4, away: 6.0 };

const opAmostraCurta = avaliarOportunidades({ meta, probs, odds, confianca: "baixa", fonteOdd: "t", amostra: 4 });
const opAmostraCheia = avaliarOportunidades({ meta, probs, odds, confianca: "alta", fonteOdd: "t", amostra: 30 });
const opSemAmostra = avaliarOportunidades({ meta, probs, odds, confianca: "alta", fonteOdd: "t" });

t("o pick carrega probBlend, probMercadoJusta e os pesos", () => {
  assert.ok(opAmostraCurta.length > 0, "deve haver pick com 82% do modelo");
  const casa = opAmostraCurta.find((o) => o.mercado === "home");
  assert.ok(casa);
  assert.strictEqual(casa.blendAplicado, true);
  assert.strictEqual(casa.pesosBlend.modelo, 0.4);
  assert.strictEqual(casa.pesosBlend.mercado, 0.6);
  assert.ok(casa.probMercadoJusta > 0 && casa.probMercadoJusta < 1);
  // probBlend fica ENTRE modelo e mercado justo
  const menor = Math.min(casa.probModelo, casa.probMercadoJusta);
  const maior = Math.max(casa.probModelo, casa.probMercadoJusta);
  assert.ok(casa.probBlend >= menor - 1e-9 && casa.probBlend <= maior + 1e-9);
});

t("amostra curta encolhe o edge publicado vs amostra cheia", () => {
  const curto = opAmostraCurta.find((o) => o.mercado === "home");
  const cheio = opAmostraCheia.find((o) => o.mercado === "home");
  assert.ok(curto && cheio);
  assert.ok(curto.valor < cheio.valor, `curto ${curto.valor} < cheio ${cheio.valor}`);
  assert.strictEqual(curto.probModelo, cheio.probModelo, "o modelo cru não muda");
});

t("sem amostra informada o comportamento antigo é preservado", () => {
  const casa = opSemAmostra.find((o) => o.mercado === "home");
  assert.ok(casa);
  assert.strictEqual(casa.blendAplicado, false);
  assert.strictEqual(casa.probBlend, casa.probModelo);
  assert.strictEqual(casa.valor, +(casa.probModelo - 1 / casa.odd).toFixed(4));
});

t("pick com prob alta continua entrando, mas o EV usa o blend", () => {
  const casa = opAmostraCurta.find((o) => o.mercado === "home");
  const evEsperado = +((casa.probBlend * casa.odd - 1) * 100).toFixed(1);
  assert.strictEqual(casa.evPct, evEsperado);
  assert.ok(/Modelo: \d+%/.test(casa.porque));
});

console.log(`\n✅ blend: ${ok} asserção(ões) verde(s)`);
