const assert = require("assert");
const {
  MERCADOS_TIPS,
  mercadoPorId,
  categoriasTips,
  avaliarMercado,
  prob1x2Radar,
  evPct,
  ANCORA_MERCADO,
  MIN_AMOSTRA,
  montarHt,
  AVISO_1T,
} = require("./tipsRadar.js");

/* ---------------- catálogo: mercados obrigatórios ---------------- */

const ids = new Set(MERCADOS_TIPS.map((m) => m.id));
for (const obrig of [
  "over15_jogo", "over25_jogo",
  "ht_over05_jogo", "ht_over15_jogo", "ht_btts_jogo",
  "cards_over15_casa", "cards_over15_fora",
  "offsides_over15_casa", "offsides_over15_fora",
  "corners_over95_jogo",
  "win_casa", "win_fora",
  "shots_over105_casa", "shots_over105_fora", "shots_over255_jogo",
  "sot_over95_casa", "sot_over95_fora", "sot_over95_jogo",
  "saves_over45_casa", "saves_over45_fora",
]) {
  assert.ok(ids.has(obrig), `mercado obrigatório ausente: ${obrig}`);
}

// ids únicos
assert.strictEqual(new Set(MERCADOS_TIPS.map((m) => m.id)).size, MERCADOS_TIPS.length, "ids duplicados");

// mercado desconhecido → null
assert.strictEqual(mercadoPorId("nao_existe"), null);

// categorias incluem os grupos exigidos
const cats = categoriasTips();
for (const c of ["Gols", "Gols 1º Tempo", "Cartões Jogo Todo", "Escanteios", "Melhor Time para Vencer", "Defesas do Goleiro"]) {
  assert.ok(cats.includes(c), `categoria ausente: ${c}`);
}

/* ---------------- mercados de 1º tempo: agora por cache (ht) ---------------- */

// Os recortes não-gols de 1º tempo deixaram de ser "indisponível" fixo: agora
// são mercados de capacidade (`disponivel:true`) que leem o cache por jogo.
for (const m of MERCADOS_TIPS) {
  const recorteNaoGol1T =
    m.id.startsWith("ht_cards") || m.id.startsWith("ht_offsides") ||
    m.id.startsWith("ht_corners") || m.id.startsWith("ht_shots") || m.id.startsWith("ht_sot");
  if (recorteNaoGol1T) {
    assert.strictEqual(m.disponivel, true, `${m.id} deveria ser calculável (cache 1T)`);
    assert.strictEqual(m.ht, true, `${m.id} deveria ter a flag ht`);
    assert.strictEqual(m.motivo, undefined, `${m.id} não deveria ter motivo fixo`);
    assert.ok(typeof m.valor === "function", `${m.id} sem extrator`);
  }
}
for (const g of ["ht_over05_jogo", "ht_over15_jogo", "ht_btts_jogo"]) {
  const m = mercadoPorId(g);
  assert.strictEqual(m.disponivel, true, `${g} deveria estar disponível`);
  assert.ok(!m.ht, `${g} é gol de 1T (histórico), não cache`);
}

/* ---------------- montarHt: ponto de vista do time ---------------- */

const htCasa = montarHt({ home: { corners: 5, cards: 1 }, away: { corners: 2, cards: 0 } }, true);
assert.strictEqual(htCasa.corners, 5);
assert.strictEqual(htCasa.oppCorners, 2);
assert.strictEqual(htCasa.cards, 1);

const htFora = montarHt({ home: { corners: 5 }, away: { corners: 2 } }, false);
assert.strictEqual(htFora.corners, 2);
assert.strictEqual(htFora.oppCorners, 5);

assert.strictEqual(montarHt(null, true), null);
assert.strictEqual(montarHt({ home: {}, away: {} }, true), null);

/* ---------------- avaliarMercado: mercado sem base (indisponível) ---------------- */

const indisp = {
  id: "fake_indisp", categoria: "x", rotulo: "x", detalhe: "x",
  escopo: "jogo", linha: 0.5, disponivel: false, motivo: "sem base na fonte",
};
const rIndisp = avaliarMercado(indisp, [], []);
assert.strictEqual(rIndisp.semDados, true);
assert.strictEqual(rIndisp.prob, null);
assert.strictEqual(rIndisp.base, "sem base na fonte");

/* ---------------- 1º tempo com cache: calcula normal ---------------- */

const jogo1T = (home, ht) => ({ gf: 0, ga: 0, home, ht });
const casaHT = [
  jogo1T(true, { corners: 5, oppCorners: 2, cards: 1, oppCards: 0, shots: 6, oppShots: 3, sot: 3, oppSot: 1, offsides: 1, oppOffsides: 0 }),
  jogo1T(true, { corners: 4, oppCorners: 1, cards: 2, oppCards: 1, shots: 5, oppShots: 2, sot: 2, oppSot: 1, offsides: 0, oppOffsides: 1 }),
  jogo1T(false, { corners: 3, oppCorners: 3, cards: 0, oppCards: 2, shots: 4, oppShots: 4, sot: 1, oppSot: 2, offsides: 2, oppOffsides: 0 }),
];

// escanteios 1T do jogo: totais 7, 5, 6 → todos > 3.5
const htEsc = avaliarMercado(mercadoPorId("ht_corners_over35_jogo"), casaHT, []);
assert.strictEqual(htEsc.semDados, false);
assert.strictEqual(htEsc.amostra, 3);
assert.strictEqual(htEsc.acertos, 3);
assert.ok(Math.abs(htEsc.prob - 1) < 1e-9);

// cartões 1T do mandante: {1,2} cai no histórico inteiro por amostra pequena
const htCar = avaliarMercado(mercadoPorId("ht_cards_over15_casa"), casaHT, []);
assert.strictEqual(htCar.amostra, 3);
assert.strictEqual(htCar.acertos, 1); // só o de 2 cartões passa de 1.5

/* ---------------- 1º tempo sem cache: aviso, nunca número ---------------- */

const semHT = avaliarMercado(
  mercadoPorId("ht_corners_over35_jogo"),
  [{ gf: 0, ga: 0 }, { gf: 0, ga: 0 }],
  [{ gf: 0, ga: 0 }],
);
assert.strictEqual(semHT.semDados, true);
assert.strictEqual(semHT.prob, null);
assert.strictEqual(semHT.base, AVISO_1T);

/* ---------------- frequência: over 1.5 gols do jogo ---------------- */

// Histórico do mandante (total gols por jogo) e do visitante.
const casa = [
  { gf: 2, ga: 1 }, // 3
  { gf: 1, ga: 0 }, // 1
  { gf: 0, ga: 0 }, // 0
  { gf: 3, ga: 2 }, // 5
];
const fora = [
  { gf: 1, ga: 1 }, // 2
  { gf: 0, ga: 2 }, // 2
  { gf: 1, ga: 1 }, // 2
];
const over15 = avaliarMercado(mercadoPorId("over15_jogo"), casa, fora);
// valores: 3,1,0,5 (casa) + 2,2,2 (fora) → acertos (>1.5): 3,5,2,2,2 = 5 de 7
assert.strictEqual(over15.amostra, 7);
assert.strictEqual(over15.acertos, 5);
assert.ok(Math.abs(over15.prob - 5 / 7) < 1e-9);
assert.deepStrictEqual(over15.serie, [true, false, false, true, true, true, true]);

/* ---------------- amostra mínima: não inventa ---------------- */

const pouco = avaliarMercado(mercadoPorId("over15_jogo"), [{ gf: 1, ga: 1 }], [{ gf: 2, ga: 0 }]);
assert.strictEqual(pouco.semDados, true, `amostra ${pouco.amostra} < ${MIN_AMOSTRA} deve dar sem dados`);
assert.strictEqual(pouco.prob, null);

/* ---------------- cartões: amarelo + vermelho do time ---------------- */

const jogosCartao = [
  { gf: 0, ga: 0, yellow: 2, red: 0 },
  { gf: 0, ga: 0, yellow: 1, red: 1 },
  { gf: 0, ga: 0, yellow: 0, red: 0 },
  { gf: 0, ga: 0, yellow: 3, red: 0 },
];
const cart = avaliarMercado(mercadoPorId("cards_over15_casa"), jogosCartao, []);
assert.strictEqual(cart.amostra, 4);
assert.strictEqual(cart.acertos, 3); // 2, 2, 3 batem 1.5; o de 0 não
assert.ok(Math.abs(cart.prob - 0.75) < 1e-9);

/* ---------------- escanteios e chutes no gol no jogo ---------------- */

const esc = avaliarMercado(
  mercadoPorId("corners_over95_jogo"),
  [{ gf: 0, ga: 0, corners: 4, oppCorners: 6 }, { gf: 0, ga: 0, corners: 3, oppCorners: 3 }],
  [{ gf: 0, ga: 0, corners: 6, oppCorners: 5 }, { gf: 0, ga: 0, corners: 2, oppCorners: 4 }],
);
// totais: 10, 6, 11, 6 → acertos (>9.5): 10, 11 = 2 de 4
assert.strictEqual(esc.amostra, 4);
assert.strictEqual(esc.acertos, 2);

const sot = avaliarMercado(
  mercadoPorId("sot_over95_jogo"),
  [{ gf: 0, ga: 0, sot: 5, oppSot: 4 }, { gf: 0, ga: 0, sot: 2, oppSot: 2 }],
  [{ gf: 0, ga: 0, sot: 3, oppSot: 3 }, { gf: 0, ga: 0, sot: 6, oppSot: 5 }],
);
// totais: 9, 4, 6, 11 → acertos (>9.5): 11 = 1 de 4
assert.strictEqual(sot.amostra, 4);
assert.strictEqual(sot.acertos, 1);

// finalizações do jogo usa shots + oppShots
const fin = avaliarMercado(
  mercadoPorId("shots_over255_jogo"),
  [{ gf: 0, ga: 0, shots: 12, oppShots: 14 }, { gf: 0, ga: 0, shots: 10, oppShots: 9 }],
  [{ gf: 0, ga: 0, shots: 14, oppShots: 13 }, { gf: 0, ga: 0, shots: 8, oppShots: 9 }],
);
// totais: 26, 19, 27, 17 → acertos (>25.5): 26, 27 = 2 de 4
assert.strictEqual(fin.acertos, 2);

/* ---------------- assimetria: mercado de "fora" usa o histórico do visitante ---------------- */

const foraCartao = avaliarMercado(
  mercadoPorId("cards_over15_fora"),
  [{ gf: 0, ga: 0, yellow: 0, red: 0 }, { gf: 0, ga: 0, yellow: 0, red: 0 }, { gf: 0, ga: 0, yellow: 0, red: 0 }],
  [{ gf: 0, ga: 0, yellow: 2, red: 0 }, { gf: 0, ga: 0, yellow: 3, red: 0 }, { gf: 0, ga: 0, yellow: 2, red: 0 }],
);
assert.strictEqual(foraCartao.amostra, 3);
assert.strictEqual(foraCartao.acertos, 3);
assert.ok(Math.abs(foraCartao.prob - 1) < 1e-9);

/* ---------------- modelo 1X2 (Poisson) ---------------- */

const p = prob1x2Radar(1.6, 1.1);
assert.ok(Math.abs(p.casa + p.empate + p.fora - 1) < 1e-9, "1X2 não soma 1");
assert.ok(p.casa > p.fora, "λ maior deveria vencer mais");

// mercado de vitória: time com mais ataque tem prob maior
const histForte = [
  { gf: 3, ga: 0, home: true }, { gf: 2, ga: 0, home: true }, { gf: 3, ga: 1, home: true },
];
const histFraco = [
  { gf: 0, ga: 2, home: false }, { gf: 1, ga: 3, home: false }, { gf: 0, ga: 2, home: false },
];
const winCasa = avaliarMercado(mercadoPorId("win_casa"), histForte, histFraco);
const winFora = avaliarMercado(mercadoPorId("win_fora"), histForte, histFraco);
assert.strictEqual(winCasa.semDados, false);
assert.ok(winCasa.prob > 0.7, `mandante forte deveria vencer com folga: ${winCasa.prob}`);
assert.ok(winFora.prob < winCasa.prob, "visitante fraco não pode ter mais chance que o mandante");

/* ---------------- EV / âncora ---------------- */

assert.strictEqual(evPct(0.6, 2.0), 20); // 0.6 × 2 − 1 = +20%
assert.strictEqual(evPct(0.5, 2.0), 0);
assert.strictEqual(evPct(0.6, null), null);
assert.strictEqual(evPct(null, 2.0), null);
assert.strictEqual(evPct(0.6, 1.0), null); // odd ≤ 1 não vale

// mercados com âncora da Pinnacle existem no catálogo
for (const id of Object.keys(ANCORA_MERCADO)) {
  const m = mercadoPorId(id);
  assert.ok(m, `âncora aponta para mercado inexistente: ${id}`);
  assert.strictEqual(m.disponivel, true, `âncora de mercado indisponível: ${id}`);
}

console.log("tipsRadar: ok");
