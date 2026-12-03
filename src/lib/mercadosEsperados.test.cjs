const assert = require("assert");
const { montarMercadosEsperados, temAlgumNumero, melhoresDoCard, ORDEM_CARD } = require("./mercadosEsperados.js");
const { evPct } = require("./mercadosPoisson.js");

/** EV como a UI mostra: 0,1 p.p. (mesmo arredondamento do card). */
const evDe = (p, o) => Math.round(evPct(p, o) * 10) / 10;

const probs = { home: 0.55, draw: 0.25, away: 0.2, over25: 0.6, under25: 0.4, btts: 0.62 };

const mercados = [
  { id: "btts", rotulo: "Ambas as equipes marcam (BTTS)", grupo: "gols", prob: 0.62, lambda: 2.7, linha: 0, amostra: 10, semDados: false, detalhe: "λ casa 1.6 · λ fora 1.1", oddAncora: 1.9 },
  { id: "over15_jogo", rotulo: "1.5+ gols na partida", grupo: "gols", prob: 0.78, lambda: 2.7, linha: 1.5, amostra: 10, semDados: false, detalhe: "λ do jogo 2.70" },
  { id: "over25_jogo", rotulo: "2.5+ gols na partida", grupo: "gols", prob: 0.6, lambda: 2.7, linha: 2.5, amostra: 10, semDados: false, detalhe: "λ do jogo 2.70", oddAncora: 2.05 },
  { id: "escanteios_jogo_85", rotulo: "8.5+ escanteios no jogo", grupo: "escanteios", prob: 0.57, lambda: 9.4, linha: 8.5, amostra: 10, semDados: false, detalhe: "λ de escanteios 9.40", estimado: true },
];

/* ---------------- as 8 linhas, na ordem contratual ---------------- */
const linhas = montarMercadosEsperados({ mercados, probs, odds: { home: 1.85, draw: 3.4, away: 4.2, over: 2.05, under: 1.8, btts: 1.95 }, amostra: 10 });
assert.strictEqual(linhas.length, 8);
assert.deepStrictEqual(linhas.map((l) => l.id), [...ORDEM_CARD]);
assert.strictEqual(temAlgumNumero(linhas), true);

const porId = Object.fromEntries(linhas.map((l) => [l.id, l]));

/* ---------------- 1X2 vem do veredito, com odd do payload ---------------- */
assert.strictEqual(porId["1x2_home"].prob, 0.55);
assert.strictEqual(porId["1x2_home"].odd, 1.85);
assert.strictEqual(porId["1x2_home"].amostra, 10);
assert.strictEqual(porId["1x2_away"].prob, 0.2);
assert.strictEqual(porId["1x2_draw"].odd, 3.4);

/* ---------------- odds: âncora do mercado vence a odd do payload ---------------- */
assert.strictEqual(porId.btts.odd, 1.9); // oddAncora do mercado, não o 1.95 do payload
assert.strictEqual(porId.over25_jogo.odd, 2.05); // iguais aqui, mas a fonte é a âncora
assert.strictEqual(porId.over15_jogo.odd, null); // sem âncora e sem odd no payload

/* ---------------- EV = prob × odd − 1, só com odd válida ---------------- */
assert.strictEqual(porId["1x2_home"].ev, evDe(0.55, 1.85));
assert.strictEqual(porId.over15_jogo.ev, null, "sem odd não existe EV");
assert.strictEqual(porId["1x2_draw"].ev, evDe(0.25, 3.4));

/* ---------------- under 2.5 é o complemento exato do veredito ---------------- */
assert.strictEqual(porId.under25_jogo.prob, 0.4);
assert.strictEqual(porId.under25_jogo.odd, 1.8);
assert.ok(Math.abs(porId.over25_jogo.prob + porId.under25_jogo.prob - 1) < 1e-9);

/* ---------------- marcadores de origem ---------------- */
assert.strictEqual(porId.escanteios_jogo_85.estimado, true);
assert.ok(/escanteios/.test(porId.escanteios_jogo_85.detalhe));
assert.ok(/λ do jogo/.test(porId.over15_jogo.detalhe));

/* ---------------- só o mercados (sem veredito): 1X2 vira "sem dados" ---------------- */
const soMercados = montarMercadosEsperados({ mercados, probs: null, odds: { home: 1.85 } });
assert.strictEqual(soMercados.length, 8);
const so = Object.fromEntries(soMercados.map((l) => [l.id, l]));
assert.strictEqual(so["1x2_home"].prob, null);
assert.strictEqual(so["1x2_home"].odd, 1.85, "odd pode existir mesmo sem prob");
assert.strictEqual(so["1x2_home"].ev, null);
assert.strictEqual(so.btts.prob, 0.62, "mercado independente do veredito continua");
assert.strictEqual(so.over15_jogo.prob, 0.78);

/* ---------------- só o veredito (sem mercados): o resto vira "sem dados" ---------------- */
const soProbs = montarMercadosEsperados({ mercados: null, probs });
const sp = Object.fromEntries(soProbs.map((l) => [l.id, l]));
assert.strictEqual(sp["1x2_home"].prob, 0.55);
assert.strictEqual(sp.btts.prob, 0.62, "BTTS cai para a prob do veredito");
assert.strictEqual(sp.over25_jogo.prob, 0.6, "Over 2.5 cai para a prob do veredito");
assert.strictEqual(sp.over15_jogo.prob, null, "Over 1.5 só existe no motor de mercados");
assert.strictEqual(sp.escanteios_jogo_85.prob, null);

/* ---------------- nada de nada: 8 linhas sem número (a UI avisa) ---------------- */
const vazio = montarMercadosEsperados({});
assert.strictEqual(vazio.length, 8);
assert.strictEqual(temAlgumNumero(vazio), false);
assert.ok(vazio.every((l) => l.prob == null && l.ev == null));

/* ---------------- odds inválidas não viram EV nem odd ---------------- */
const oddsPodres = montarMercadosEsperados({
  probs,
  odds: { home: 0, draw: Number.NaN, away: null },
});
const podres = Object.fromEntries(oddsPodres.map((l) => [l.id, l]));
assert.strictEqual(podres["1x2_home"].odd, null);
assert.strictEqual(podres["1x2_draw"].odd, null);
assert.strictEqual(podres["1x2_away"].odd, null);
assert.strictEqual(podres["1x2_home"].ev, null);

/* ---------------- melhores do card: só EV positivo, ordenado ---------------- */
const melhores = melhoresDoCard(linhas, 0);
assert.ok(melhores.every((l) => (l.ev ?? 0) > 0));
assert.ok(melhores.length >= 1);
for (let i = 1; i < melhores.length; i++) assert.ok(melhores[i - 1].ev >= melhores[i].ev);

console.log(`✅ mercadosEsperados ok — ${linhas.length} linhas, EV positivo em ${melhores.length}: ${melhores.map((m) => `${m.rotulo} ${m.ev?.toFixed(1)}%`).join(" · ")}`);
