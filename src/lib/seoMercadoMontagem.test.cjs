const assert = require("assert");
const { montarMercado, montarIndice, LIMITE_JOGOS } = require("./seoMercadoMontagem.js");
const { mercadoPorSlug, janelaPorSlug } = require("./seoMercados.js");

/* --------------------------------------------------------------------------
   Fábricas: um DiaSnapshot mínimo, no formato que `seoMercadoDados` entrega.
   -------------------------------------------------------------------------- */
const fx = (o = {}) => ({
  id: o.id ?? 1,
  inicio: new Date(o.iso || "2026-11-30T22:00:00.000Z"),
  liveState: o.state || "NS",
  isPostponed: !!o.postponed,
  homeScoreFt: o.hf ?? 0,
  awayScoreFt: o.af ?? 0,
  ligaId: o.ligaId ?? 1,
  liga: o.liga || "Brasileirão",
  pais: o.pais || "Brasil",
  casa: o.casa || `Casa ${o.id ?? 1}`,
  fora: o.fora || `Fora ${o.id ?? 1}`,
  logoCasa: null,
  logoFora: null,
});

const an = (id, fixtureId, summary) => ({
  id,
  fixtureId,
  summary: summary === undefined ? `resumo-${id}` : summary,
  createdAt: new Date("2026-11-30T10:00:00.000Z"),
});

const pr = (analysisId, market, selection, probability) => ({ analysisId, market, selection, probability });

const dia = (o = {}) => ({
  data: o.data || "2026-11-30",
  fixtures: o.fixtures || [],
  analises: o.analises || [],
  predicoes: o.predicoes || [],
  valores: o.valores || [],
});

const hoje = janelaPorSlug("hoje");
const ontem = janelaPorSlug("ontem");
const m1x2 = mercadoPorSlug("1x2");
const mBtts = mercadoPorSlug("ambas-marcam");
const m25 = mercadoPorSlug("menos-mais-2-5");
const mDicas = mercadoPorSlug("melhores-dicas");

/* ============================================================
   1X2 — "maior do mercado" vira a seleção da linha
   ============================================================ */
let r = montarMercado(
  dia({
    fixtures: [fx({ id: 1 })],
    analises: [an(10, 1)],
    predicoes: [pr(10, "1X2", "Home", 0.5), pr(10, "1X2", "Draw", 0.28), pr(10, "1X2", "Away", 0.22)],
  }),
  hoje,
  m1x2,
);
assert.strictEqual(r.jogos.length, 1);
assert.strictEqual(r.jogos[0].sel, "Casa", "maior probabilidade do 1X2");
assert.strictEqual(r.jogos[0].prob, 50);
assert.strictEqual(r.jogos[0].probOposta, null, "1X2 não tem complemento");
assert.strictEqual(r.jogos[0].odd, null, "sem value bet não há odd");
assert.strictEqual(r.jogos[0].ev, null);
assert.strictEqual(r.jogos[0].resultado, null, "janela aberta nunca mostra resultado");

/* Piso do catálogo filtra: 40% < piso de 45% do 1X2 */
r = montarMercado(
  dia({
    fixtures: [fx({ id: 2 })],
    analises: [an(11, 2)],
    predicoes: [pr(11, "1X2", "Home", 0.4), pr(11, "1X2", "Draw", 0.32), pr(11, "1X2", "Away", 0.28)],
  }),
  hoje,
  m1x2,
);
assert.strictEqual(r.jogos.length, 0, "abaixo do piso da lista não entra");

/* ============================================================
   Seleção fixa — BTTS e linha de gols com complemento
   ============================================================ */
r = montarMercado(
  dia({
    fixtures: [fx({ id: 3 })],
    analises: [an(12, 3)],
    predicoes: [pr(12, "BTTS", "Yes", 0.62), pr(12, "BTTS", "No", 0.38)],
  }),
  hoje,
  mBtts,
);
assert.strictEqual(r.jogos[0].sel, "Ambas marcam");
assert.strictEqual(r.jogos[0].prob, 62);
assert.strictEqual(r.jogos[0].probOposta, 38, "complemento vem da seleção oposta");
assert.strictEqual(r.jogos[0].mercadoChave, "BTTS");

r = montarMercado(
  dia({
    fixtures: [fx({ id: 4 })],
    analises: [an(13, 4)],
    predicoes: [pr(13, "Over/Under", "Over 2.5", 0.57), pr(13, "Over/Under", "Under 2.5", 0.43)],
  }),
  hoje,
  m25,
);
assert.strictEqual(r.jogos[0].sel, "Mais de 2.5", "seleção do banco vira português na tela");
assert.strictEqual(r.jogos[0].prob, 57);
assert.strictEqual(r.jogos[0].probOposta, 43);
assert.strictEqual(r.jogos[0].selChave, "Over 2.5", "a chave crua é preservada para liquidar");

/* Jogo sem a seleção pedida não entra */
r = montarMercado(
  dia({ fixtures: [fx({ id: 5 })], analises: [an(14, 5)], predicoes: [pr(14, "BTTS", "Yes", 0.7)] }),
  hoje,
  m25,
);
assert.strictEqual(r.jogos.length, 0, "mercado ausente na análise = sem linha");

/* Fixture sem análise não entra */
r = montarMercado(dia({ fixtures: [fx({ id: 6 })], analises: [] }), hoje, m1x2);
assert.strictEqual(r.jogos.length, 0);

/* ============================================================
   RESULTADO DE ONTEM — resolveSelection no render
   ============================================================ */
const fixtureFinal = (o = {}) => fx({ id: o.id ?? 20, state: "FT", hf: o.hf ?? 2, af: o.af ?? 1, iso: o.iso });

/* 2-1 em casa: Casa venceu (green), Empate/Fora perderam (red) */
r = montarMercado(
  dia({
    fixtures: [fx({ id: 20, state: "FT", hf: 2, af: 1 })],
    analises: [an(30, 20)],
    predicoes: [pr(30, "1X2", "Home", 0.55), pr(30, "1X2", "Draw", 0.25), pr(30, "1X2", "Away", 0.2)],
  }),
  ontem,
  m1x2,
);
assert.strictEqual(r.jogos.length, 1, "jogo finalizado entra na página de ontem");
assert.strictEqual(r.jogos[0].resultado, "green", "2-1 com pick Casa fecha verde");
assert.strictEqual(r.jogos[0].placar, "2-1", "placar final publicado");

/* 0-0: BTTS Não acerta (green) e ambas-marcam (Yes) erra (red) */
r = montarMercado(
  dia({
    fixtures: [fx({ id: 21, state: "FT", hf: 0, af: 0 })],
    analises: [an(31, 21)],
    predicoes: [pr(31, "BTTS", "Yes", 0.7), pr(31, "BTTS", "No", 0.3)],
  }),
  ontem,
  mBtts,
);
assert.strictEqual(r.jogos[0].resultado, "red", "0-0 derruba 'ambas marcam'");

/* Mesma análise na janela de hoje: sem selo de resultado */
r = montarMercado(
  dia({
    fixtures: [fx({ id: 22, state: "FT", hf: 2, af: 1 })],
    analises: [an(32, 22)],
    predicoes: [pr(32, "1X2", "Home", 0.55), pr(32, "1X2", "Draw", 0.25), pr(32, "1X2", "Away", 0.2)],
  }),
  hoje,
  m1x2,
);
assert.strictEqual(r.jogos[0].resultado, null, "só a janela de auditoria mostra green/red");
assert.strictEqual(r.jogos[0].placar, null, "hoje não publica placar final");

/* Jogo que NÃO está FT não aparece em ontem — o portão que evita "0-0 acertou" */
r = montarMercado(
  dia({
    fixtures: [fx({ id: 23, state: "NS", hf: 0, af: 0 })],
    analises: [an(33, 23)],
    predicoes: [pr(33, "1X2", "Home", 0.6), pr(33, "1X2", "Draw", 0.25), pr(33, "1X2", "Away", 0.15)],
  }),
  ontem,
  m1x2,
);
assert.strictEqual(r.jogos.length, 0, "jogo sem placar final não entra na auditoria de ontem");

/* Adiado com FT gravado: entra, mas SEM selo (void não é acerto nem erro) */
r = montarMercado(
  dia({
    fixtures: [fx({ id: 24, state: "FT", hf: 3, af: 0, postponed: true })],
    analises: [an(34, 24)],
    predicoes: [pr(34, "1X2", "Home", 0.6), pr(34, "1X2", "Draw", 0.25), pr(34, "1X2", "Away", 0.15)],
  }),
  ontem,
  m1x2,
);
assert.strictEqual(r.jogos.length, 1);
assert.strictEqual(r.jogos[0].resultado, null, "adiado não recebe verde nem vermelho");

/* Linha de gols em ontem: 4 gols com Over 3.5 → green; 2 gols → red */
const linha35 = mercadoPorSlug("menos-mais-3-5");
r = montarMercado(
  dia({
    fixtures: [fx({ id: 25, state: "FT", hf: 3, af: 1 })],
    analises: [an(35, 25)],
    predicoes: [pr(35, "Over/Under", "Over 3.5", 0.5), pr(35, "Over/Under", "Under 3.5", 0.5)],
  }),
  ontem,
  linha35,
);
assert.strictEqual(r.jogos[0].resultado, "green", "4 gols fecha o Over 3.5");

/* ============================================================
   Melhores dicas — EV manda na ordem
   ============================================================ */
const valor = (analysisId, market, selection, probability, odds, value) => ({
  analysisId,
  market,
  selection,
  probability,
  odds,
  value,
});

r = montarMercado(
  dia({
    fixtures: [fx({ id: 40, casa: "A", iso: "2026-11-30T18:00:00.000Z" }), fx({ id: 41, casa: "B" })],
    analises: [an(50, 40), an(51, 41)],
    predicoes: [],
    valores: [valor(50, "1X2", "Home", 0.45, 2.5, 0.125), valor(51, "BTTS", "Yes", 0.6, 1.8, 0.08)],
  }),
  hoje,
  mDicas,
);
assert.strictEqual(r.jogos.length, 2);
assert.strictEqual(r.jogos[0].fixtureId, 40, "maior EV primeiro (12,5% > 8%)");
assert.strictEqual(r.jogos[0].ev, 12.5);
assert.strictEqual(r.jogos[0].odd, 2.5);
assert.strictEqual(r.jogos[0].prob, 45);
assert.strictEqual(r.jogos[1].sel, "Ambas marcam");

/* Sem odd não é dica: EV não existe sem preço */
r = montarMercado(
  dia({
    fixtures: [fx({ id: 42 })],
    analises: [an(52, 42)],
    valores: [valor(52, "1X2", "Home", 0.7, 1, 0)],
  }),
  hoje,
  mDicas,
);
assert.strictEqual(r.jogos.length, 0, "odd <= 1 não gera linha");

/* Probabilidade fora de 0..1 na fonte não vira 140% na tela */
r = montarMercado(
  dia({
    fixtures: [fx({ id: 43 })],
    analises: [an(53, 43)],
    valores: [valor(53, "1X2", "Home", 1.4, 2, 0.5)],
  }),
  hoje,
  mDicas,
);
assert.strictEqual(r.jogos.length, 0, "probabilidade inválida é descartada, não publicada");

/* ============================================================
   Ordenação e limite
   ============================================================ */
const muitos = Array.from({ length: 25 }, (_, i) => ({
  f: fx({ id: 100 + i, iso: `2026-11-30T${String(10 + (i % 12)).padStart(2, "0")}:00:00.000Z` }),
  a: an(200 + i, 100 + i),
  p: pr(200 + i, "BTTS", "Yes", 0.6 + i / 1000), // acima do piso de 55% do catálogo
}));
r = montarMercado(
  dia({
    fixtures: muitos.map((m) => m.f),
    analises: muitos.map((m) => m.a),
    predicoes: muitos.map((m) => m.p),
  }),
  hoje,
  mBtts,
);
assert.strictEqual(r.jogos.length, LIMITE_JOGOS, "respeita o limite da página");
assert.ok(r.jogos[0].prob >= r.jogos[r.jogos.length - 1].prob, "ordenado por probabilidade");

/* ============================================================
   Cobertura → porta de indexação
   ============================================================ */
const seis = Array.from({ length: 6 }, (_, i) => ({
  f: fx({ id: 300 + i, liga: ["Brasileirão", "Premier League", "La Liga"][i % 3], ligaId: i % 3 }),
  a: an(400 + i, 300 + i, `resumo distinto ${i}`),
  p: pr(400 + i, "BTTS", "Yes", 0.7),
}));
r = montarMercado(
  dia({
    fixtures: seis.map((s) => s.f),
    analises: seis.map((s) => s.a),
    predicoes: seis.map((s) => s.p),
  }),
  hoje,
  mBtts,
);
assert.deepStrictEqual(r.cobertura, { jogos: 6, ligas: 3, assinaturas: r.cobertura.assinaturas });
assert.strictEqual(r.porta.indexavel, true, "6 jogos em 3 ligas indexa");
assert.strictEqual(r.ligas.length, 3, "bloco de ligas para link interno");
assert.strictEqual(r.atualizadoEm, "2026-11-30T10:00:00.000Z", "lastModified vem da análise");

/* Cinco jogos: no ar, mas fora do índice */
r = montarMercado(
  dia({
    fixtures: seis.slice(0, 5).map((s) => s.f),
    analises: seis.slice(0, 5).map((s) => s.a),
    predicoes: seis.slice(0, 5).map((s) => s.p),
  }),
  hoje,
  mBtts,
);
assert.strictEqual(r.jogos.length, 5, "a página continua mostrando o que existe");
assert.strictEqual(r.porta.indexavel, false, "mas não pede indexação");
assert.ok(/base curta/.test(r.porta.motivos[0]));

/* Análise repetida (mesmo summary em todos) derruba a indexação */
const repetido = seis.map((s, i) => ({ ...s, a: an(400 + i, 300 + i, "mesmo resumo") }));
r = montarMercado(
  dia({
    fixtures: repetido.map((s) => s.f),
    analises: repetido.map((s) => s.a),
    predicoes: repetido.map((s) => s.p),
  }),
  hoje,
  mBtts,
);
assert.strictEqual(r.porta.indexavel, false, "motor travado não pede indexação");
assert.ok(/repetidas/.test(r.porta.motivos[0]));

/* ============================================================
   Índice da janela
   ============================================================ */
const indice = montarIndice(
  dia({
    fixtures: seis.map((s) => s.f),
    analises: seis.map((s) => s.a),
    predicoes: [...seis.map((s) => s.p), ...seis.map((s, i) => pr(400 + i, "1X2", "Home", 0.5))],
  }),
  hoje,
);
assert.strictEqual(indice.itens.length, 6, "um card por mercado ATIVO (melhores-dicas fica fora até ter value bet)");
assert.strictEqual(indice.totalJogos, 6);
assert.strictEqual(indice.data, "2026-11-30");
const cardBtts = indice.itens.find((i) => i.mercado.slug === "ambas-marcam");
assert.strictEqual(cardBtts.jogos, 6);
assert.strictEqual(cardBtts.indexavel, true);

console.log("seoMercadoMontagem: ok — piso, complemento, green/red e porta validados");
