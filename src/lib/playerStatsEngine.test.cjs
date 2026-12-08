const assert = require("assert");
const {
  MERCADOS_INDIVIDUAIS,
  montarRankingsJogadores,
  rankingDoMercado,
  MIN_AMOSTRA_RANKING,
} = require("./playerStatsEngine.js");

/* ------------------------------------------------------------------ */
/* Fixtures: 3 do time da casa, 2 do visitante, com dados parciais.    */
/* ------------------------------------------------------------------ */

const jogo = (o) => ({ ...o });

const atacante = {
  id: "home-1",
  nome: "Atacante Casa",
  time: "Casa",
  lado: "home",
  posicao: "F",
  foto: "http://x/1.png",
  jogos: [
    jogo({ gols: 1, assistencias: 0, finalizacoes: 4, chutesNoGol: 2, cartoes: 0, amarelos: 0, vermelhos: 0, faltasSofridas: 2, faltasCometidas: 1 }),
    jogo({ gols: 0, assistencias: 1, finalizacoes: 5, chutesNoGol: 3, cartoes: 1, amarelos: 1, vermelhos: 0, faltasSofridas: 3, faltasCometidas: 2 }),
    jogo({ gols: 2, assistencias: 0, finalizacoes: 3, chutesNoGol: 1, cartoes: 0, amarelos: 0, vermelhos: 0, faltasSofridas: 1, faltasCometidas: 0 }),
  ],
};

const zagueiro = {
  id: "home-2",
  nome: "Zagueiro Casa",
  time: "Casa",
  lado: "home",
  posicao: "D",
  foto: null,
  jogos: [
    jogo({ gols: 0, cartoes: 1, amarelos: 1, vermelhos: 0, faltasCometidas: 3, faltasSofridas: 0 }),
    jogo({ gols: 0, cartoes: 2, amarelos: 1, vermelhos: 1, faltasCometidas: 4, faltasSofridas: 1 }),
    jogo({ gols: 1, cartoes: 1, amarelos: 1, vermelhos: 0, faltasCometidas: 2, faltasSofridas: 2 }),
  ],
};

const goleiro = {
  id: "home-3",
  nome: "Goleiro Casa",
  time: "Casa",
  lado: "home",
  posicao: "GK",
  foto: null,
  jogos: [jogo({ defesas: 3 }), jogo({ defesas: 5 }), jogo({ defesas: 4 })],
};

/* Visitante: fonte SEM cartões por cor (só o total) e sem desarmes. */
const visitante = {
  id: "away-1",
  nome: "Meia Fora",
  time: "Fora",
  lado: "away",
  posicao: "M",
  foto: null,
  jogos: [
    jogo({ gols: 0, assistencias: 2, finalizacoes: 2, chutesNoGol: 0, cartoes: 0 }),
    jogo({ gols: 1, assistencias: 0, finalizacoes: 1, chutesNoGol: 1, cartoes: 1 }),
    jogo({ gols: 0, assistencias: 1, finalizacoes: 3, chutesNoGol: 2, cartoes: 0 }),
  ],
};

const semDado = {
  id: "away-2",
  nome: "Reserva Fora",
  time: "Fora",
  lado: "away",
  posicao: "M",
  foto: null,
  jogos: [{}, {}],
};

const elenco = [atacante, zagueiro, goleiro, visitante, semDado];

/* ------------------------------------------------------------------ */
/* Catálogo                                                            */
/* ------------------------------------------------------------------ */
assert.strictEqual(MERCADOS_INDIVIDUAIS.length, 10);
const ids = MERCADOS_INDIVIDUAIS.map((m) => m.id);
for (const esperado of [
  "gols",
  "assistencias",
  "cartoes_amarelos",
  "cartoes_vermelhos",
  "desarmes",
  "faltas_sofridas",
  "faltas_cometidas",
  "defesas",
  "finalizacoes",
  "chutes_no_gol",
]) {
  assert.ok(ids.includes(esperado), `mercado ausente: ${esperado}`);
}

/* ------------------------------------------------------------------ */
/* Indisponível ≠ vazio (regra de ouro)                                */
/* ------------------------------------------------------------------ */
const r = montarRankingsJogadores(elenco, { n: 3 });

// desarmes: ninguém tem o dado → sai do ranking e entra em indisponíveis
const indisp = r.indisponiveis.map((i) => i.id);
assert.ok(indisp.includes("desarmes"), "desarmes deveria estar indisponível");
const desarmesIndisp = r.indisponiveis.find((i) => i.id === "desarmes");
assert.strictEqual(desarmesIndisp.motivo, "fonte_sem_dado");
assert.ok(/Indisponível/.test(desarmesIndisp.texto));
assert.ok(!r.mercados.some((m) => m.mercado.id === "desarmes"));

// zum: nenhum mercado tem itens vazios
for (const m of r.mercados) assert.ok(m.itens.length > 0, `mercado vazio: ${m.mercado.id}`);

/* ------------------------------------------------------------------ */
/* Gols: Top por lado, ordenado por média ponderada                     */
/* ------------------------------------------------------------------ */
const gols = r.mercados.find((m) => m.mercado.id === "gols");
assert.ok(gols);
const casaGols = gols.itens.filter((i) => i.lado === "home");
assert.deepStrictEqual(casaGols.map((i) => i.jogadorId), ["home-1", "home-2"]);
// Atacante: (1·1 + 0·2 + 2·3)/6 = 7/6 = 1.166… → 1.17
assert.strictEqual(casaGols[0].media, 1.17);
assert.strictEqual(casaGols[0].suficiente, true);
assert.strictEqual(casaGols[0].total, 3);
assert.strictEqual(casaGols[0].amostra, 3);
// 2 de 3 jogos com gol → 0.667
assert.strictEqual(casaGols[0].frequencia, 0.667);
assert.strictEqual(casaGols[0].linha, 0.5);
// barra relativa ao líder do mercado
assert.strictEqual(gols.itens[0].barra, 1);

// Visitante: 1 gol em 3 jogos
const foraGols = gols.itens.filter((i) => i.lado === "away");
assert.deepStrictEqual(foraGols.map((i) => i.jogadorId), ["away-1"]);
// (0·1 + 1·2 + 0·3)/6 = 0.33
assert.strictEqual(foraGols[0].media, 0.33);

/* ------------------------------------------------------------------ */
/* Cartões: split por cor só quando a fonte manda                      */
/* ------------------------------------------------------------------ */
const amarelos = r.mercados.find((m) => m.mercado.id === "cartoes_amarelos");
assert.ok(amarelos);
// Zagueiro: (1·1 + 1·2 + 1·3)/6 = 1
const zAm = amarelos.itens.find((i) => i.jogadorId === "home-2");
assert.strictEqual(zAm.media, 1);
assert.strictEqual(zAm.suficiente, true);
// O visitante só tem `cartoes` (total): NÃO entra no mercado de cor
assert.ok(!amarelos.itens.some((i) => i.jogadorId === "away-1"), "total de cartão não pode virar amarelo");

const vermelhos = r.mercados.find((m) => m.mercado.id === "cartoes_vermelhos");
// Zagueiro tomou 1 vermelho em 3 jogos: (0·1 + 1·2 + 0·3)/6 = 0.33
const zVm = vermelhos.itens.find((i) => i.jogadorId === "home-2");
assert.strictEqual(zVm.media, 0.33);

/* ------------------------------------------------------------------ */
/* Goleiros: mercado de defesas é exclusivo de GK                      */
/* ------------------------------------------------------------------ */
const defesas = r.mercados.find((m) => m.mercado.id === "defesas");
assert.deepStrictEqual(defesas.itens.map((i) => i.jogadorId), ["home-3"]);
// (3·1 + 5·2 + 4·3)/6 = 25/6 = 4.166… → 4.17
assert.strictEqual(defesas.itens[0].media, 4.17);
// Só há UM goleiro no confronto, então ele não deve aparecer duplicado
assert.strictEqual(defesas.itens.length, 1);

/* ------------------------------------------------------------------ */
/* Amostra curta não vira leitura firme                                 */
/* ------------------------------------------------------------------ */
const curto = [{
  id: "x-1",
  nome: "Novato",
  time: "X",
  lado: "home",
  posicao: "F",
  jogos: [{ gols: 1 }, { gols: 0 }],
}];
const rc = montarRankingsJogadores(curto);
const golsCurto = rc.mercados.find((m) => m.mercado.id === "gols");
assert.ok(golsCurto, "com 2 jogos o mercado ainda existe");
assert.strictEqual(golsCurto.itens[0].suficiente, false, "amostra 2 < mínimo 3");
assert.strictEqual(golsCurto.itens[0].barra, 0, "sem amostra suficiente não há barra");
assert.strictEqual(MIN_AMOSTRA_RANKING, 3);

/* ------------------------------------------------------------------ */
/* Elenco vazio → tudo indisponível                                     */
/* ------------------------------------------------------------------ */
const vazio = montarRankingsJogadores([]);
assert.strictEqual(vazio.mercados.length, 0);
assert.strictEqual(vazio.indisponiveis.length, MERCADOS_INDIVIDUAIS.length);

/* ------------------------------------------------------------------ */
/* Top N: 3..5, e porLado:false devolve no máximo N                   */
/* ------------------------------------------------------------------ */
const geral = montarRankingsJogadores(elenco, { n: 3, porLado: false });
const golsGeral = geral.mercados.find((m) => m.mercado.id === "gols");
assert.ok(golsGeral.itens.length <= 3);
assert.strictEqual(montarRankingsJogadores(elenco, { n: 9 }).mercados[0].itens.length <= 10, true);

/* ------------------------------------------------------------------ */
/* rankingDoMercado                                                    */
/* ------------------------------------------------------------------ */
assert.strictEqual(rankingDoMercado(elenco, "desarmes"), null);
assert.ok(rankingDoMercado(elenco, "gols"));
assert.strictEqual(rankingDoMercado(elenco, "gols").mercado.rotulo, "Gols");

/* ------------------------------------------------------------------ */
/* Tags (líderes da liga) chegam ao item                              */
/* ------------------------------------------------------------------ */
const comTag = montarRankingsJogadores(elenco, { tagsDe: (j) => (j.id === "home-1" ? ["Artilheiro da Liga"] : []) });
const golsTag = comTag.mercados.find((m) => m.mercado.id === "gols");
assert.deepStrictEqual(golsTag.itens.find((i) => i.jogadorId === "home-1").tags, ["Artilheiro da Liga"]);
assert.deepStrictEqual(golsTag.itens.find((i) => i.jogadorId === "home-2").tags, []);

console.log("playerStatsEngine: ok");
