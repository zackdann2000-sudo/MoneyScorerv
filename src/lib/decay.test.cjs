const assert = require("assert");
const {
  MEIA_VIDA_DIAS,
  pesoDecaimento,
  pesosDeJogo,
  mediaPonderadaComPesos,
  mediaComDecaimento,
  diasAtras,
  agoraMs,
} = require("./decay.js");
const { teamRates } = require("./model.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

const AGORA = "2026-12-06T12:00:00Z";
const diasAntes = (d) => new Date(Date.parse(AGORA) - d * 86400000).toISOString();

/* ---------------- 1. curva de decaimento ---------------- */
t("meia-vida padrão é 60 dias", () => assert.strictEqual(MEIA_VIDA_DIAS, 60));

t("jogo de hoje pesa 1", () => {
  assert.strictEqual(pesoDecaimento(0), 1);
  assert.strictEqual(pesoDecaimento(-3), 1, "data no futuro não ganha peso");
  assert.strictEqual(pesoDecaimento(null), 1, "sem data não é punido");
});

t("60 dias pesa 0.5, 120 pesa 0.25", () => {
  assert.strictEqual(pesoDecaimento(60), 0.5);
  assert.strictEqual(pesoDecaimento(120), 0.25);
});

t("30 dias ~ 0.707 (raiz de meio)", () => {
  assert.ok(Math.abs(pesoDecaimento(30) - Math.SQRT1_2) < 1e-9);
});

t("meia-vida customizada: 30 dias → 0.5 aos 30 dias", () => {
  assert.strictEqual(pesoDecaimento(30, 30), 0.5);
});

t("peso tem piso (não vira 0)", () => {
  assert.ok(pesoDecaimento(5000) >= 1e-4);
});

/* ---------------- 2. diasAtras / agoraMs ---------------- */
t("diasAtras mede em dias com âncora fixa", () => {
  assert.strictEqual(diasAtras(diasAntes(90), { agora: AGORA }), 90);
  assert.strictEqual(diasAtras("2026-12-06T12:00:00Z", { agora: AGORA }), 0);
});

t("diasAtras aceita epoch em segundos e em ms", () => {
  const ms = Date.parse(AGORA);
  assert.strictEqual(diasAtras(ms / 1000, { agora: AGORA }), 0);
  assert.strictEqual(diasAtras(ms, { agora: AGORA }), 0);
});

t("data inválida devolve null (e não NaN)", () => {
  assert.strictEqual(diasAtras("não é data", { agora: AGORA }), null);
  assert.strictEqual(diasAtras(null, { agora: AGORA }), null);
});

t("agoraMs cai no relógio quando não é informado", () => {
  const antes = Date.now();
  const v = agoraMs();
  assert.ok(v >= antes && v <= Date.now());
});

/* ---------------- 3. média ponderada ---------------- */
t("pesos uniformes devolvem a média aritmética exata", () => {
  const r = mediaPonderadaComPesos([1, 2, 3, 4], [1, 1, 1, 1], null);
  assert.strictEqual(r.media, 2.5);
  assert.strictEqual(r.pesosUniformes, true);
  assert.strictEqual(r.amostra, 4);
});

t("peso recente puxa a média para o lado recente", () => {
  const velho = mediaPonderadaComPesos([1, 1, 1, 5], [0.25, 0.25, 0.25, 1], null).media;
  const simples = 2;
  assert.ok(velho > simples, "o jogo recente (5 gols) precisa pesar mais");
  // (0.25+0.25+0.25+5) / 1.75 = 3.2857…
  assert.ok(Math.abs(velho - 5.75 / 1.75) < 1e-9);
});

t("null/NaN e peso 0 são ignorados", () => {
  const r = mediaPonderadaComPesos([null, 2, undefined, 4, NaN], [1, 1, 1, 1, 0], null);
  assert.strictEqual(r.amostra, 2);
  assert.strictEqual(r.media, 3);
});

t("série vazia devolve null", () => {
  assert.strictEqual(mediaPonderadaComPesos([], []).media, null);
  assert.strictEqual(mediaPonderadaComPesos([null], [1]).media, null);
});

t("casas controla o arredondamento", () => {
  assert.strictEqual(mediaPonderadaComPesos([1, 1, 2], [1, 1, 7], 2).media, 1.78);
  assert.strictEqual(mediaPonderadaComPesos([1, 1, 2], [1, 1, 7], 6).media, 1.777778);
  assert.strictEqual(mediaPonderadaComPesos([1, 1, 2], [1, 1, 7], null).media, 16 / 9);
});

/* ---------------- 4. integração com o motor ---------------- */
const jogo = (o) => ({
  id: o.id ?? String(o.i),
  date: o.date,
  league: "bra.1",
  home: o.home,
  gf: o.gf,
  ga: o.ga,
  res: o.gf > o.ga ? "V" : o.gf === o.ga ? "E" : "D",
  xgEst: null,
  oppXgEst: null,
  xgF: null,
  xgA: null,
  corners: 5,
  oppCorners: 5,
  yellow: 1,
  red: 0,
  oppYellow: 1,
  fouls: 12,
  oppFouls: 12,
  sot: 4,
  oppSot: 4,
  shots: 10,
  poss: 50,
  htGf: 0,
  htGa: 0,
});

t("sem datas distintas, teamRates não muda nenhum número", () => {
  const games = [3, 2, 1, 2, 1].map((g, i) => jogo({ i, date: "2026-05-01", home: true, gf: g, ga: 1 }));
  const antes = teamRates(games, { agora: AGORA });
  const semOpcao = teamRates(games);
  assert.deepStrictEqual(
    [antes.gfAvg, antes.gaAvg, antes.gfHome, antes.weightedGf],
    [semOpcao.gfAvg, semOpcao.gaAvg, semOpcao.gfHome, semOpcao.weightedGf],
  );
  assert.strictEqual(antes.gfAvg, 1.8, "média aritmética preservada");
});

t("time em crise recente tem gfAvg puxado para o presente", () => {
  // 5 goleadas antigas (180 dias) e 5 jogos ruins recentes.
  const antigos = [4, 4, 4, 4, 4].map((g, i) => jogo({ i, date: diasAntes(180), home: true, gf: g, ga: 1 }));
  const recentes = [0, 0, 0, 0, 0].map((g, i) => jogo({ i: 10 + i, date: diasAntes(5), home: true, gf: g, ga: 1 }));
  const decaido = teamRates([...recentes, ...antigos], { agora: AGORA, meiaVidaDias: 60 });
  const quasePlano = teamRates([...recentes, ...antigos], { agora: AGORA, meiaVidaDias: 3650 });
  assert.ok(Math.abs(quasePlano.gfAvg - 2) < 0.05, `sem decaimento fica perto de 2, veio ${quasePlano.gfAvg}`);
  assert.ok(decaido.gfAvg < 1, `esperado < 1, veio ${decaido.gfAvg}`);
  assert.ok(decaido.gfAvg < quasePlano.gfAvg);
});

t("recorte casa/fora também decai", () => {
  const casaVelha = [3, 3].map((g, i) => jogo({ i, date: diasAntes(200), home: true, gf: g, ga: 1 }));
  const foraRecente = [0, 0].map((g, i) => jogo({ i: 5 + i, date: diasAntes(2), home: false, gf: g, ga: 1 }));
  const r = teamRates([...foraRecente, ...casaVelha], { agora: AGORA });
  assert.ok(r.gfHome > r.gfAway, "casa antiga ainda aparece no recorte, mas os dois são decaídos");
  assert.ok(r.gfAway < 0.5, "os jogos recentes fora pesam mais dentro do recorte");
});

t("meia-vida maior suaviza a reação (menos decaimento)", () => {
  const antigos = [5, 5, 5].map((g, i) => jogo({ i, date: diasAntes(120), home: true, gf: g, ga: 0 }));
  const recentes = [0, 0, 0].map((g, i) => jogo({ i: 9 + i, date: diasAntes(1), home: true, gf: g, ga: 0 }));
  const curta = teamRates([...recentes, ...antigos], { agora: AGORA, meiaVidaDias: 30 }).gfAvg;
  const longa = teamRates([...recentes, ...antigos], { agora: AGORA, meiaVidaDias: 365 }).gfAvg;
  // Meia-vida curta = jogo de 120 dias quase some → média fica perto dos 0 recentes.
  assert.ok(curta < longa, `meia-vida curta deve esquecer os 5 gols antigos: ${curta} vs ${longa}`);
  assert.ok(curta < 1 && longa > 2);
});

t("mediaComDecaimento é atalho consistente", () => {
  const pontos = [
    { date: diasAntes(0), valor: 2 },
    { date: diasAntes(60), valor: 0 },
  ];
  // pesos 1 e 0.5 → (2*1 + 0*0.5) / 1.5 = 1.33
  assert.strictEqual(mediaComDecaimento(pontos, { agora: AGORA }), 1.33);
});

t("pesosDeJogo devolve um peso por jogo", () => {
  const pesos = pesosDeJogo([{ date: diasAntes(0) }, { date: diasAntes(60) }, { date: null }], { agora: AGORA });
  assert.deepStrictEqual(pesos, [1, 0.5, 1]);
});

console.log(`\n✅ decay: ${ok} asserção(ões) verde(s)`);
