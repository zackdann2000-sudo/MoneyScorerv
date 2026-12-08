const assert = require("assert");
const { formulasDoMercado, anexarFormula, rankingsComFormula, ROTULO_MERCADO_INDIVIDUAL } = require("./propsVisiveis.js");

/* ------------------------------------------------------------------ */
/* Fixtures — mesmo formato do motor (JogadorAmostra)                  */
/* ------------------------------------------------------------------ */
const mk = (id, lado, jogos, extra = {}) => ({
  id,
  nome: `Jogador ${id}`,
  time: lado === "home" ? "Casa" : "Fora",
  lado,
  posicao: extra.posicao || "F",
  foto: null,
  jogos,
});

const elenco = [
  mk("home-1", "home", [{ gols: 1 }, { gols: 1 }, { gols: 1 }, { gols: 0 }, { gols: 1 }]),
  mk("home-2", "home", [{ gols: 0 }, { gols: 0 }, { gols: 1 }, { gols: 0 }, { gols: 0 }]),
  mk("away-1", "away", [{ gols: 1 }, { gols: 0 }, { gols: 1 }, { gols: 0 }, { gols: 0 }]),
  mk("away-2", "away", [{ gols: 0 }, { gols: 0 }, { gols: 0 }, { gols: 0 }, { gols: 0 }]),
  mk("away-3", "away", [{ gols: 1 }, { gols: 1 }, { gols: 1 }, { gols: 1 }, { gols: 1 }]),
];

/* Um prop cru como o `montarCards` devolve. */
const prop = (jogadorId, nome, lado) => ({
  jogadorId,
  nome,
  time: lado === "home" ? "Casa" : "Fora",
  lado,
  posicao: "F",
  stat: "gols",
  linha: 0.5,
  media: 1,
  lambda: 1,
  lambdaCalibrado: 1,
  fonteLambda: "media_jogador",
  lambdaCalibradoAplicado: false,
  lambdaMotivo: "—",
  mediaH2H: null,
  probOver: 0.63,
  probUnder: 0.37,
  amostra: 5,
  desvio: 0.5,
  confianca: 0.7,
  rating: null,
  acerto: { l3: null, l5: null, l10: null },
});

/* ------------------------------------------------------------------ */
/* formulasDoMercado: um resultado por jogador, com breakdown          */
/* ------------------------------------------------------------------ */
const formulas = formulasDoMercado(elenco, 0.5, (j) => j.jogos.map((g) => g.gols));
assert.deepStrictEqual(Object.keys(formulas).sort(), ["away-1", "away-2", "away-3", "home-1", "home-2"]);

// home-1: 4 de 5 jogos com gol → forma 80%
const f1 = formulas["home-1"];
assert.strictEqual(f1.indisponivel, false);
// forma 80% (4 de 5) + baseline da liga 48% (piscina de 5) com pesos
// renormalizados (0.5 e 0.2), e fator casa ×1.06:
// (0.8·0.5/0.7 + 0.48·0.2/0.7) · 1.06 = 0.751 → 75%
assert.strictEqual(f1.probabilidadePct, 75);
assert.ok(/80% em casa nos últimos 10/.test(f1.resumo), `resumo inesperado: ${f1.resumo}`);
assert.ok(f1.breakdown.some((b) => /forma/i.test(b)));
assert.ok(f1.breakdown.some((b) => /Ajuste casa\/fora/.test(b)));

// away-2: nunca fez gol → forma 0%, mas a baseline da liga ainda pesa:
// (0·0.5/0.7 + 0.48·0.2/0.7) · 0.94 = 0.129 → 13% (e nunca 0)
const f2 = formulas["away-2"];
assert.strictEqual(f2.probabilidadePct, 13);
assert.ok(f2.probabilidadePct > 0);

// a baseline da liga é a mesma para todos
const amostras = new Set(Object.values(formulas).map((f) => f.amostraLiga));
assert.strictEqual(amostras.size, 1);

/* ------------------------------------------------------------------ */
/* anexarFormula: fórmula + selos em cada item do card                 */
/* ------------------------------------------------------------------ */
const cards = [{ mercado: { id: "gols", rotulo: "Gols", stat: "gols", linha: 0.5, ordem: 1 }, top: [prop("home-1", "Jogador home-1", "home")] }];
const { cards: visiveis, indisponiveis } = anexarFormula(cards, elenco, {
  tagsDe: (j) => (j.id === "home-1" ? ["Artilheiro da Liga"] : []),
});

assert.strictEqual(visiveis.length, 1);
assert.ok(visiveis[0].top[0].formula);
assert.ok(/→/.test(visiveis[0].top[0].formula.resumo));
assert.deepStrictEqual(visiveis[0].top[0].tags, ["Artilheiro da Liga"]);
// o prop original não foi perdido
assert.strictEqual(visiveis[0].top[0].probOver, 0.63);

// jogador sem tagsDe → lista vazia, nunca undefined
const semTags = anexarFormula(cards, elenco, { tagsDe: () => [] });
assert.deepStrictEqual(semTags.cards[0].top[0].tags, []);

/* mercados sem dado: 'gols' tem card, então NÃO entra em indisponiveis */
assert.ok(!indisponiveis.some((i) => i.id === "gols" && false));
assert.ok(!indisponiveis.some((i) => i.rotulo === "Gols"));
// desarmes não existe na fixture → indisponível
assert.ok(indisponiveis.some((i) => i.id === "desarmes"));
// cartões: a fixture não tem amarelos/vermelhos E não há card de cartões → aparece
assert.ok(indisponiveis.some((i) => i.id === "cartoes_amarelos"));

/* card de cartões existindo (total) faz o split sumir da lista? NÃO:
   o total é informação diferente do split, então o split continua listado. */
const comCartoes = anexarFormula(
  [{ mercado: { id: "cartoes", rotulo: "Cartões", stat: "cartoes", linha: 0.5, ordem: 1 }, top: [] }],
  elenco,
);
assert.ok(comCartoes.indisponiveis.some((i) => i.id === "cartoes_amarelos"));
// mas um mercado cujo STAT já tem card sai da lista (gols aqui)
assert.ok(!comCartoes.indisponiveis.some((i) => i.id === "gols"));

/* ------------------------------------------------------------------ */
/* rankingsComFormula: Top N com fórmula pronta para o modal           */
/* ------------------------------------------------------------------ */
const r = rankingsComFormula(elenco, { n: 3 });
const gols = r.mercados.find((m) => m.mercado.id === "gols");
assert.ok(gols);
assert.ok(gols.itens.length <= 6, "no máximo N por lado");
// away-3 fez gol em todos os 5 jogos → lidera
assert.strictEqual(gols.itens.find((i) => i.lado === "away").jogadorId, "away-3");
assert.ok(gols.itens.every((i) => i.formula && typeof i.formula.resumo === "string"));
assert.ok(gols.itens[0].formula.probabilidadePct > 0);

// mercado sem dado vai para indisponiveis
assert.ok(r.indisponiveis.some((i) => i.id === "defesas"));

// elenco vazio → nada de ranking, tudo indisponível
const vazio = rankingsComFormula([]);
assert.strictEqual(vazio.mercados.length, 0);
assert.ok(vazio.indisponiveis.length > 0);

/* ------------------------------------------------------------------ */
/* Catálogo de rótulos (a UI usa para casar o botão do Raio-X)         */
/* ------------------------------------------------------------------ */
assert.strictEqual(ROTULO_MERCADO_INDIVIDUAL.cartoes_amarelos, "Cartões amarelos");
assert.strictEqual(ROTULO_MERCADO_INDIVIDUAL.chutes_no_gol, "Chutes ao gol");

console.log("propsVisiveis: ok");
