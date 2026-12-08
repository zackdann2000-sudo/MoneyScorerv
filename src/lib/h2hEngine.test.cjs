const assert = require("assert");
const {
  resumirH2H,
  divergenciaPlacar,
  analiseH2H,
  MIN_H2H_CONFIAVEL,
  cascataConfrontos,
  resumirH2HCascata,
  textoBaseH2H,
  ESCADA_BASES_H2H,
} = require("./h2hEngine.js");

/* ---------- vazio / sem dado → null (regra de ouro) ---------- */
assert.strictEqual(resumirH2H(null), null);
assert.strictEqual(resumirH2H([]), null);
assert.strictEqual(resumirH2H(undefined), null);
// placar inválido não vira número inventado
assert.strictEqual(resumirH2H([{ golsCasa: NaN, golsFora: 1 }]), null);

/* ---------- 5 confrontos reais ---------- */
const jogos = [
  { golsCasa: 1, golsFora: 0, data: "2026-01-10" },
  { golsCasa: 1, golsFora: 1, data: "2026-02-10" },
  { golsCasa: 2, golsFora: 0, data: "2026-03-10" },
  { golsCasa: 1, golsFora: 2, data: "2026-04-10" },
  { golsCasa: 0, golsFora: 3, data: "2026-05-10" },
];
const r = resumirH2H(jogos);
assert.strictEqual(r.total, 5);
assert.strictEqual(r.confiavel, true);
assert.strictEqual(MIN_H2H_CONFIAVEL, 3);

// Over 1.5: 1,1,2,3,3 gols → 4 de 5 (o 1-0 não passa)
assert.deepStrictEqual(r.over15, { acertos: 4, total: 5, pct: 80 });
// Over 2.5: totais 1,2,2,3,3 → só os dois de 3 gols passam
assert.deepStrictEqual(r.over25, { acertos: 2, total: 5, pct: 40 });
// Over 3.5: 3 gols não passa; 3 gols não passa → 0
assert.deepStrictEqual(r.over35, { acertos: 0, total: 5, pct: 0 });
// BTTS: 1-1, 1-2 → 2 de 5
assert.deepStrictEqual(r.btts, { acertos: 2, total: 5, pct: 40 });
// Clean sheet em qualquer lado: 1-0, 2-0, 0-3 → 3 de 5
assert.deepStrictEqual(r.cleanSheets, { acertos: 3, total: 5, pct: 60 });

/* ---------- placar exato mais repetido ---------- */
// 1-0 aparece 1x, 1-1 1x, 2-0 1x, 1-2 1x, 0-3 1x → empate total, vale o primeiro
assert.ok(r.placarComum);
assert.strictEqual(r.placarComum.vezes, 1);
assert.strictEqual(r.placarComum.oddJusta, 5);

const repetido = resumirH2H([
  { golsCasa: 1, golsFora: 0, data: "2026-01-10" },
  { golsCasa: 1, golsFora: 0, data: "2026-02-10" },
  { golsCasa: 1, golsFora: 0, data: "2026-03-10" },
  { golsCasa: 2, golsFora: 2, data: "2026-04-10" },
]);
assert.strictEqual(repetido.placarComum.placar, "1-0");
assert.strictEqual(repetido.placarComum.vezes, 3);
assert.strictEqual(repetido.placarComum.pct, 75);
assert.strictEqual(repetido.placarComum.oddJusta, 1.33);
assert.ok(Math.abs(repetido.placarComum.prob - 0.75) < 1e-9);

/* ---------- médias só quando a fonte entrega ---------- */
assert.strictEqual(r.medias.cartoes, null);
assert.strictEqual(r.medias.faltas, null);
assert.strictEqual(r.medias.escanteios, null);

const comExtras = resumirH2H([
  { golsCasa: 1, golsFora: 0, cartoes: 4, faltas: 20, escanteios: 9 },
  { golsCasa: 2, golsFora: 1, cartoes: 6, faltas: 26, escanteios: 11 },
]);
assert.strictEqual(comExtras.medias.cartoes, 5);
assert.strictEqual(comExtras.medias.faltas, 23);
assert.strictEqual(comExtras.medias.escanteios, 10);

// mistura: só um jogo tem o dado → média desse jogo, não zero
const parcial = resumirH2H([
  { golsCasa: 1, golsFora: 0, cartoes: 3, faltas: null },
  { golsCasa: 0, golsFora: 0, cartoes: null, faltas: 18 },
]);
assert.strictEqual(parcial.medias.cartoes, 3);
assert.strictEqual(parcial.medias.faltas, 18);

/* ---------- amostra curta ---------- */
const dois = resumirH2H([
  { golsCasa: 1, golsFora: 0 },
  { golsCasa: 2, golsFora: 1 },
]);
assert.strictEqual(dois.total, 2);
assert.strictEqual(dois.confiavel, false);

/* ---------- texto usa só o que existe ---------- */
assert.ok(r.texto.includes("5 confrontos"));
assert.ok(r.texto.includes("Over 1.5 saiu em 4 (80%)"));
assert.ok(!r.texto.includes("NaN"));
assert.ok(!r.texto.toLowerCase().includes("undefined"));

/* ---------- divergência com odd de mercado ---------- */
assert.strictEqual(divergenciaPlacar(r.placarComum, null), null);
assert.strictEqual(divergenciaPlacar(r.placarComum, 0), null);
assert.strictEqual(divergenciaPlacar(null, 10), null);

// placar 1-0 saiu 3 de 4 (75%) → odd justa 1.33; mercado 2.00 = EV +50%
const d = divergenciaPlacar(repetido.placarComum, 2);
assert.ok(d);
assert.strictEqual(d.rotulo, "valor");
assert.strictEqual(d.oddJusta, 1.33);
assert.ok(d.evPct > 40);

// mercado abaixo do justo → evitar
assert.strictEqual(divergenciaPlacar(repetido.placarComum, 1.1).rotulo, "evitar");
// mercado no preço justo (~1.33) → neutro
assert.strictEqual(divergenciaPlacar(repetido.placarComum, 1.4).rotulo, "neutro");

/* ============ analiseH2H — o que mais acontece no confronto ============ */

// sem H2H suficiente → null (nunca lista vazia fingindo análise)
assert.strictEqual(analiseH2H(null), null);
assert.strictEqual(analiseH2H(undefined), null);
assert.strictEqual(analiseH2H([]), null);
assert.strictEqual(analiseH2H([{ golsCasa: 1, golsFora: 0 }]), null, `${MIN_H2H_CONFIAVEL} confrontos é o mínimo`);
assert.strictEqual(
  analiseH2H([
    { golsCasa: 1, golsFora: 0 },
    { golsCasa: 1, golsFora: 1 },
  ]),
  null,
  "2 confrontos ainda não sustentam insight",
);
// placar inválido não vira dado
assert.strictEqual(analiseH2H([{ golsCasa: NaN, golsFora: 1 }, { golsCasa: 1, golsFora: 1 }]), null);

/* 10 confrontos: over 1.5 em todos, ambas marcam em 6, over 2.5 em 4. */
const h2hDez = [
  { golsCasa: 2, golsFora: 1 }, // 3 gols · btts · over2.5
  { golsCasa: 1, golsFora: 1 }, // 2 · btts
  { golsCasa: 3, golsFora: 1 }, // 4 · btts · over2.5
  { golsCasa: 2, golsFora: 0 }, // 2 · sem btts
  { golsCasa: 1, golsFora: 2 }, // 3 · btts · over2.5
  { golsCasa: 1, golsFora: 1 }, // 2 · btts
  { golsCasa: 4, golsFora: 0 }, // 4 · sem btts · over2.5
  { golsCasa: 1, golsFora: 0 }, // 1 · sem btts · sem over1.5
  { golsCasa: 2, golsFora: 2 }, // 4 · btts · over2.5
  { golsCasa: 1, golsFora: 1 }, // 2 · btts
];
const insights = analiseH2H(h2hDez);
assert.ok(Array.isArray(insights));
assert.strictEqual(insights.length, 3, "devolve exatamente as 3 mais frequentes");
assert.strictEqual(insights[0].id, "over15");
assert.strictEqual(insights[0].rotulo, "Over 1.5 gols");
assert.strictEqual(insights[0].acertos, 9);
assert.strictEqual(insights[0].total, 10);
assert.strictEqual(insights[0].pct, 90);
// a segunda/terceira são as mais frequentes depois dela, em ordem decrescente
assert.ok(insights[1].pct <= insights[0].pct && insights[2].pct <= insights[1].pct, "ordem decrescente");
assert.ok(insights.every((i) => i.pct >= 0 && i.pct <= 100 && i.total >= MIN_H2H_CONFIAVEL));

// cartões só entram quando TODOS os jogos têm o dado; com 1 buraco, sai da lista
const comCartoes = h2hDez.map((g) => ({ ...g, cartoes: 6 }));
const comCartoesInsight = analiseH2H(comCartoes, 3);
assert.ok(comCartoesInsight.some((i) => i.id === "cartoes45"), "cartões com dado em 10/10 entram");
const meioCartoes = h2hDez.map((g, i) => ({ ...g, cartoes: i < 5 ? 6 : null }));
const comMeioCartoes = analiseH2H(meioCartoes, 10);
const cartoes5 = comMeioCartoes.find((i) => i.id === "cartoes45");
assert.ok(cartoes5, "5 de 10 com dado já sustenta o mercado (piso é 3)");
assert.strictEqual(cartoes5.total, 5, "o total publicado é o nº de jogos COM o dado, não 10");
assert.strictEqual(cartoes5.acertos, 5);

// com menos de 3 jogos tendo cartões, o mercado sai da lista
const doisCartoes = h2hDez.map((g, i) => ({ ...g, cartoes: i < 2 ? 6 : null }));
assert.ok(
  !analiseH2H(doisCartoes, 10).some((i) => i.id.startsWith("cartoes")),
  "cartões com dado em 2/10 não entram",
);

// limite respeitado e determinístico
assert.strictEqual(analiseH2H(h2hDez, 1).length, 1);
assert.deepStrictEqual(analiseH2H(h2hDez), analiseH2H(h2hDez), "mesma entrada, mesmo resultado");

// só 3 confrontos já é analisável (piso do MIN_H2H_CONFIAVEL), mas plataforma
// diz que é pouco: o número existe, com total = 3.
const tres = analiseH2H(h2hDez.slice(0, 3));
assert.ok(tres && tres.length === 3);
assert.strictEqual(tres[0].total, 3);

console.log(`✅ h2hEngine ok — ${r.total} jogos, over1.5 ${r.over15.pct}%, placar comum ${repetido.placarComum.placar} ${repetido.placarComum.vezes}x`);

/* ========================================================================== */
/* CASCATA DE BASE — 10 → 5 → 3 → 0                                           */
/* ========================================================================== */

assert.deepStrictEqual([...ESCADA_BASES_H2H], [10, 5, 3]);
const semJogador = (g) => g.jogador !== false;

/* 10 confrontos, todos com dado de jogador → base 10 */
const dezOk = cascataConfrontos(h2hDez);
assert.strictEqual(dezOk.baseUsada, 10);
assert.strictEqual(dezOk.jogos.length, 10);
assert.strictEqual(dezOk.confrontosDisponiveis, 10);

/* 10 confrontos, só os 4 mais recentes têm roster individual → base 3 */
// (os 4 recentes são os primeiros da lista: o payload vem do mais novo ao mais velho)
const parcialRoster = h2hDez.map((g, i) => ({ ...g, jogador: i < 4 }));
const c3a = cascataConfrontos(parcialRoster, { temDadosJogadores: semJogador });
assert.strictEqual(c3a.baseUsada, 3, "4 com dado não alcança o degrau 5");
assert.strictEqual(c3a.jogos.length, 3, "usa os 3 mais recentes com dado");
assert.strictEqual(c3a.comDado, 4);
assert.strictEqual(c3a.confrontosDisponiveis, 10);

/* 7 dos 10 com dado → degrau 5, usando os 5 mais recentes com dado */
const seteDeDez = h2hDez.map((g, i) => ({ ...g, jogador: i < 7 }));
const c5 = cascataConfrontos(seteDeDez, { temDadosJogadores: semJogador });
assert.strictEqual(c5.baseUsada, 5);
assert.strictEqual(c5.jogos.length, 5);
assert.strictEqual(c5.comDado, 7, "o descarte de 2 confrontos fica declarado");

/* Só 2 dos 10 têm dado → nem o degrau 3 se sustenta: base 0 */
const curto = h2hDez.map((g, i) => ({ ...g, jogador: i < 2 }));
const c0 = cascataConfrontos(curto, { temDadosJogadores: semJogador });
assert.strictEqual(c0.baseUsada, 0);
assert.deepStrictEqual(c0.jogos, []);
assert.strictEqual(c0.comDado, 2);

/* Nenhum confronto com o dado → base 0, lista vazia (nunca base inventada) */
const nenhum = cascataConfrontos(h2hDez.map((g) => ({ ...g, jogador: false })), {
  temDadosJogadores: semJogador,
});
assert.strictEqual(nenhum.baseUsada, 0);
assert.deepStrictEqual(nenhum.jogos, []);

/* Só 4 confrontos na fonte: a base NUNCA é 10, é 3 */
const quatro = cascataConfrontos(h2hDez.slice(0, 4));
assert.strictEqual(quatro.baseUsada, 3);
assert.strictEqual(quatro.jogos.length, 3, "o degrau não pode passar do que existe");

/* Menos de 3 confrontos na fonte → 0 */
assert.strictEqual(cascataConfrontos(h2hDez.slice(0, 2)).baseUsada, 0);
assert.strictEqual(cascataConfrontos([]).baseUsada, 0);
assert.strictEqual(cascataConfrontos(null).baseUsada, 0);
assert.strictEqual(cascataConfrontos(undefined).baseUsada, 0);

/* resumirH2HCascata devolve resumo + base, e null quando não há base */
const comBase = resumirH2HCascata(h2hDez);
assert.strictEqual(comBase.baseUsada, 10);
assert.ok(comBase.resumo);
assert.strictEqual(comBase.resumo.total, 10);

const semBase = resumirH2HCascata(h2hDez.slice(0, 2));
assert.strictEqual(semBase.baseUsada, 0);
assert.strictEqual(semBase.resumo, null, "sem base não existe resumo");

/* Texto pronto da base */
assert.ok(/Base usada: 5 confrontos \(de 10 disponíveis\)/.test(textoBaseH2H(5, 10)));
assert.strictEqual(textoBaseH2H(3, 3), "Base usada: 3 confrontos.");
assert.strictEqual(textoBaseH2H(1, 1), "Base usada: 1 confronto.");
assert.strictEqual(textoBaseH2H(0), "Sem confrontos com dados suficientes.");

console.log("✅ h2hEngine cascata ok — bases 10/5/3/0");
