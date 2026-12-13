const assert = require("assert");
const {
  ranquearRadar,
  mediaDoTime,
  lambdaDoConfronto,
  metricasDe,
  serieDe,
  validarLinha,
  linhaNaFaixa,
  ehMercadoRadar,
  MIN_AMOSTRA_TIME,
  PISO_PADRAO,
  LINHA_PADRAO,
  MAX_SERIE,
} = require("./radarMercados.js");

/* ----------------------------- fixtures ----------------------------- */

/** Time com amostra cheia e médias exatas (produz 6, cede 4). */
function timeCheio(nome, overrides = {}) {
  const jogos = [];
  for (let i = 0; i < 8; i++) {
    jogos.push({
      date: `2026-06-${String(10 + i).padStart(2, "0")}T20:00:00Z`,
      corners: 6,
      oppCorners: 4,
      fouls: 12,
      oppFouls: 12,
      yellow: 2,
      red: 0,
      oppYellow: 2,
      oppRed: 0,
      ...overrides,
    });
  }
  return { nome, jogos };
}

/** Time com amostra curta (7 jogos — abaixo do mínimo de 8). */
function timeCurto(nome) {
  const cheio = timeCheio(nome);
  return { nome, jogos: cheio.jogos.slice(0, MIN_AMOSTRA_TIME - 1) };
}

function confronto(id, casa, fora, extras = {}) {
  return {
    id,
    liga: "eng.1",
    hora: "15:00",
    casa,
    fora,
    ...extras,
  };
}

/* ------------------------- 1. Validação de linha ------------------------- */

assert.strictEqual(validarLinha(9.5), true, "9.5 é meia-linha válida");
assert.strictEqual(validarLinha(24.5), true, "24.5 é meia-linha válida");
assert.strictEqual(validarLinha(9), false, "linha inteira não é de mercado");
assert.strictEqual(validarLinha(0), false, "linha zero é inválida");
assert.strictEqual(validarLinha(-1.5), false, "linha negativa é inválida");
assert.strictEqual(validarLinha("9.5"), false, "linha string é inválida");
assert.strictEqual(validarLinha(NaN), false, "NaN é inválido");
assert.strictEqual(linhaNaFaixa("escanteios", 9.5), true);
assert.strictEqual(linhaNaFaixa("escanteios", 3.5), false, "3.5 escanteios está fora da faixa");
assert.ok(ehMercadoRadar("cartoes"));
assert.ok(!ehMercadoRadar("gols"));

/* ------------------------- 2. Extração de métricas ------------------------- */

// Cartões = amarelos + vermelhos (e o mesmo do adversário).
const mCartoes = metricasDe("cartoes", { date: "x", yellow: 2, red: 1, oppYellow: 3, oppRed: 1 });
assert.strictEqual(mCartoes.produzido, 3, "amarelos + vermelhos");
assert.strictEqual(mCartoes.cedido, 4, "cartões do adversário = amarelos + vermelhos dele");

// null nunca vira 0.
const mNulo = metricasDe("escanteios", { date: "x", corners: null, oppCorners: undefined });
assert.strictEqual(mNulo.produzido, null);
assert.strictEqual(mNulo.cedido, null);

// Vermelho ausente não derruba o cartão do time.
const mSemVermelho = metricasDe("cartoes", { date: "x", yellow: 2, red: null });
assert.strictEqual(mSemVermelho.produzido, 2);

/* ------------------------- 3. Médias e λ cruzado ------------------------- */

// Casa produz 6 / cede 4; fora produz 4 / cede 6.
const casa = timeCheio("Casa");
const fora = timeCheio("Fora", { corners: 4, oppCorners: 6 });
const mc = mediaDoTime("escanteios", casa.jogos);
const mf = mediaDoTime("escanteios", fora.jogos);
assert.strictEqual(mc.produzido, 6);
assert.strictEqual(mc.cedido, 4);
assert.strictEqual(mc.amostra, 8);
assert.strictEqual(mf.produzido, 4);
assert.strictEqual(mf.cedido, 6);

// λ cruzado: casa = (6 produz + 6 cedido pelo fora)/2 = 6; fora = (4 + 4)/2 = 4.
const lambda = lambdaDoConfronto("escanteios", mc, mf);
assert.strictEqual(lambda, 10, "λ cruzado = 6 + 4");

// Sem "cedido" na fonte, o lado cai no produzido — nunca em zero.
const semCedido = mediaDoTime("faltas", [{ date: "x", fouls: 12, oppFouls: null }]);
assert.strictEqual(semCedido.cedido, null);
assert.strictEqual(semCedido.produzido, 12);

// Time inteiro sem dado: média null, amostra 0 — nunca média 0.
const vazio = mediaDoTime("escanteios", [{ date: "x", corners: null, oppCorners: null }]);
assert.strictEqual(vazio.produzido, null);
assert.strictEqual(vazio.amostra, 0);

/* ------------------------- 4. Probabilidade (Poisson) ------------------------- */

// Piso padrão (65%): prob ~0.54 fica FORA — é o comportamento esperado.
const resPadrao = ranquearRadar([confronto("m1", casa, fora)], "escanteios", 9.5);
assert.strictEqual(resPadrao.selecionados.length, 0, "prob 0.54 < piso 0.65 fica fora");

const res = ranquearRadar([confronto("m1", casa, fora)], "escanteios", 9.5, { piso: 0.5 });
assert.strictEqual(res.selecionados.length, 1, "jogo com base entra no rank");
const e = res.selecionados[0];
// P(X > 9.5) com λ = 10 → 1 - P(X ≤ 9) ≈ 0.5421
assert.ok(Math.abs(e.prob - 0.5421) < 0.001, `prob de Over 9.5 com λ=10 é ~0.5421 (veio ${e.prob})`);
assert.strictEqual(e.lambda, 10);
assert.strictEqual(e.mediaCasa, 6);
assert.strictEqual(e.mediaFora, 4);
assert.strictEqual(e.amostraCasa, 8);
assert.strictEqual(e.amostraFora, 8);

/* ------------------------- 5. Filtro de piso ------------------------- */

// Over 12.5 com λ=10 → ~0.208, abaixo do piso de 65% → fora do rank.
const resPiso = ranquearRadar([confronto("m1", casa, fora)], "escanteios", 12.5);
assert.strictEqual(resPiso.selecionados.length, 0, "prob abaixo do piso não entra");
assert.strictEqual(resPiso.semBase.length, 0, "fora do piso NÃO é 'sem base' — é filtrado");

// Piso customizado: com piso 0.2, o mesmo jogo entra.
const resPisoBaixo = ranquearRadar([confronto("m1", casa, fora)], "escanteios", 12.5, { piso: 0.2 });
assert.strictEqual(resPisoBaixo.selecionados.length, 1);
assert.ok(Math.abs(resPisoBaixo.selecionados[0].prob - 0.2084) < 0.001);

/* ------------------------- 6. Amostra curta → semBase ------------------------- */

const resCurto = ranquearRadar(
  [confronto("m2", timeCurto("Curto"), fora)],
  "escanteios",
  9.5,
);
assert.strictEqual(resCurto.selecionados.length, 0, "mandante sem amostra mínima fica fora");
assert.strictEqual(resCurto.semBase.length, 1);
assert.strictEqual(resCurto.semBase[0].motivo, "amostra-casa", "motivo aponta o time fraco");
assert.strictEqual(resCurto.semBase[0].amostraCasa, MIN_AMOSTRA_TIME - 1);
assert.strictEqual(resCurto.semBase[0].amostraFora, 8);

// Fraco é o visitante agora.
const resCurtoFora = ranquearRadar(
  [confronto("m3", casa, timeCurto("Curto"))],
  "escanteios",
  9.5,
);
assert.strictEqual(resCurtoFora.semBase[0].motivo, "amostra-fora");

// minAmostra customizado: com 5, o time de 7 jogos volta a ser elegível.
const resMin5 = ranquearRadar(
  [confronto("m2", timeCurto("Curto"), fora)],
  "escanteios",
  9.5,
  { minAmostra: 5, piso: 0.5 },
);
assert.strictEqual(resMin5.selecionados.length, 1, "minAmostra menor reabilita o jogo");
assert.strictEqual(resMin5.semBase.length, 0);

/* ------------------------- 7. Série mesclada e cronológica ------------------------- */

// Casa: totais 10,8,12,... Fora: 10 sempre. Linha 9.5 → casa alterna, fora bate.
const s = serieDe("escanteios", casa.jogos, fora.jogos, 9.5);
assert.ok(s.total > 0 && s.total <= MAX_SERIE, "série recortada no máximo");
assert.strictEqual(s.serie.length, s.total);
// Recorte pega os 10 mais recentes: 8 da casa + 2 do fora → os 2 últimos são do fora (datas maiores).
assert.strictEqual(s.serie[8], 1, "penúltimo é jogo do fora (total 10 > 9.5)");
assert.strictEqual(s.serie[9], 1);

// Jogo com metade do total ausente não entra na série (nunca vira 0).
const sBuraco = serieDe(
  "escanteios",
  [{ date: "2026-06-01", corners: null, oppCorners: 5 }],
  fora.jogos,
  9.5,
);
assert.ok(sBuraco.total <= MAX_SERIE);
assert.ok(sBuraco.total >= 8, "o jogo furado saiu, os válidos ficaram");

/* ------------------------- 8. Ranking e faltas/cartões ------------------------- */

// Faltas: λ = 24 (12 + 12, cruzado = (12+12)/2 × 2 = 24).
const resFaltas = ranquearRadar([confronto("m4", casa, fora)], "faltas", 23.5, { piso: 0.5 });
assert.strictEqual(resFaltas.selecionados.length, 1);
assert.strictEqual(resFaltas.selecionados[0].lambda, 24);
// P(X > 23.5) com λ=24 ≈ 0.5272
assert.ok(Math.abs(resFaltas.selecionados[0].prob - 0.5272) < 0.001,
  `faltas λ=24 Over 23.5 ≈ 0.5272 (veio ${resFaltas.selecionados[0].prob})`);

// Ranking: maior probabilidade primeiro.
const alto = timeCheio("Alto", { corners: 8, oppCorners: 6 }); // λ casa = (8+6)/2 + (4+4)/2 = 11
const resRank = ranquearRadar(
  [confronto("b1", casa, fora), confronto("a2", alto, fora)],
  "escanteios",
  9.5,
  { piso: 0.5 },
);
assert.strictEqual(resRank.selecionados.length, 2);
assert.strictEqual(resRank.selecionados[0].id, "a2", "λ maior → prob maior → primeiro");
assert.ok(resRank.selecionados[0].prob > resRank.selecionados[1].prob);

// maxItens corta a lista mantendo a ordem.
const resMax = ranquearRadar(
  [confronto("b1", casa, fora), confronto("a2", alto, fora)],
  "escanteios",
  9.5,
  { maxItens: 1, piso: 0.5 },
);
assert.strictEqual(resMax.selecionados.length, 1);
assert.strictEqual(resMax.selecionados[0].id, "a2");

/* ------------------------- 9. Linha inválida lança ------------------------- */

assert.throws(() => ranquearRadar([confronto("m1", casa, fora)], "escanteios", 9), /Linha inválida/);

/* ------------------------- 10. Padrões de linha ------------------------- */

assert.strictEqual(LINHA_PADRAO.escanteios, 9.5);
assert.strictEqual(LINHA_PADRAO.cartoes, 4.5);
assert.strictEqual(LINHA_PADRAO.faltas, 24.5);
assert.strictEqual(PISO_PADRAO, 0.65);
for (const mercado of ["escanteios", "cartoes", "faltas"]) {
  assert.ok(
    linhaNaFaixa(mercado, LINHA_PADRAO[mercado]),
    `linha padrão de ${mercado} dentro da faixa do stepper`,
  );
}

console.log("radarMercados: todos os testes passaram");
