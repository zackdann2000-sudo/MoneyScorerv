const assert = require("assert");
const {
  melhorLinhaOver,
  taxaAoMenos,
  calcularScore,
  calcularDvp,
  calcularMelhorLinha,
  chaveBestLine,
  LINHAS_POR_MERCADO,
  MERCADOS_BEST_LINE,
  MIN_AMOSTRA,
} = require("./bestLine.js");

/* -------------------- melhorLinhaOver -------------------- */

// Série toda acima de 3.5 mas não de 4.5 → melhor linha = a MAIOR que mantém 10/10.
const r1 = melhorLinhaOver([4, 5, 6, 7, 8, 9, 10, 11, 12, 13], [2.5, 3.5, 4.5, 5.5]);
assert.strictEqual(r1.linha, 3.5, "deveria escolher 3.5 (maior linha com 10/10)");
assert.strictEqual(r1.acertos, 10);
assert.strictEqual(r1.total, 10);

// Com um zero, nem 2.5 é 10/10; maior linha com o máximo (9) é a maior candidata.
const r2 = melhorLinhaOver([0, 5, 6, 7, 8, 9, 10, 11, 12, 13], [0.5, 1.5, 2.5]);
assert.strictEqual(r2.acertos, 9);
assert.strictEqual(r2.linha, 2.5, "maior linha ainda com 9 acertos");

// vazio
assert.strictEqual(melhorLinhaOver([], [1.5, 2.5]), null);
assert.strictEqual(melhorLinhaOver([3, 4], []), null);

/* -------------------- taxaAoMenos -------------------- */

const ta = taxaAoMenos([5, 5, 4, 3, 2, 1], 3.5, 5);
assert.strictEqual(ta.total, 5);
assert.strictEqual(ta.acertos, 3); // 5,5,4 > 3.5
assert.ok(Math.abs(ta.taxa - 0.6) < 1e-9);
assert.strictEqual(ta.indisponivel, false);

// amostra insuficiente (menos que MIN_AMOSTRA)
const pouca = taxaAoMenos([5, 5], 3.5, 5);
assert.strictEqual(pouca.indisponivel, true);
assert.strictEqual(pouca.taxa, null);
assert.strictEqual(pouca.nota, "Amostra insuficiente");
assert.ok(MIN_AMOSTRA === 3);

/* -------------------- calcularScore (0–99) -------------------- */

// taxa 1.0 e projeção 5 vs linha 2.5 → margem 1, amostra cheia → 99
assert.strictEqual(calcularScore(1, 5, 2.5), 99);
// taxa 0.5, projeção == linha → margem 0 → round(99*0.7*0.5)=35
assert.strictEqual(calcularScore(0.5, 3.5, 3.5), 35);
// fator de amostra: com 5 jogos (C=0.875) a nota cai → round(99*0.875*1)=87
assert.strictEqual(calcularScore(1, 5, 2.5, 5), 87);
// fator de amostra nunca infla acima do teto 99
assert.ok(calcularScore(1, 99, 0.5) <= 99);
// sem dados
assert.strictEqual(calcularScore(null, 5, 2.5), null);
assert.strictEqual(calcularScore(0.8, null, 2.5), null);

/* -------------------- calcularDvp (Defesas Alvo) -------------------- */

const dvp = calcularDvp([3, 4, 5], 4);
assert.strictEqual(dvp.indisponivel, false);
assert.strictEqual(dvp.media, 4);
assert.strictEqual(dvp.amostra, 3);
assert.strictEqual(dvp.deltaPct, 0); // média == projeção

const dvpFavoravel = calcularDvp([6, 6, 6], 4); // adversário cede 6 vs projeção 4 → +50%
assert.strictEqual(dvpFavoravel.deltaPct, 50);

const dvpCurto = calcularDvp([5, 5], 4);
assert.strictEqual(dvpCurto.indisponivel, true);
assert.strictEqual(dvpCurto.nota, "Amostra insuficiente");
assert.strictEqual(dvpCurto.media, null);

/* -------------------- calcularMelhorLinha -------------------- */

// 20 jogos com o mesmo padrão (3..7). Mais recente primeiro na entrada.
const serie20 = [3, 4, 5, 6, 7, 3, 4, 5, 6, 7, 3, 4, 5, 6, 7, 3, 4, 5, 6, 7];
const res = calcularMelhorLinha({
  serie: serie20,
  h2h: [4, 5, 6],
  dvpSerie: [5, 6, 7],
  linhas: LINHAS_POR_MERCADO.corners,
  matchup: "vs COR · Casa",
});
assert.strictEqual(res.indisponivel, false);
assert.strictEqual(res.projecao, 5); // média dos 10 primeiros = 5
assert.strictEqual(res.linha, 2.5); // toda a amostra passou de 2.5 (mínimo é 3)
assert.strictEqual(res.acertos, 10);
assert.strictEqual(res.total, 10);
assert.strictEqual(res.taxa, 1);
assert.strictEqual(res.score, 99);
// DvP: adversário cede 6/jogo vs projeção 5 → +20%
assert.strictEqual(res.dvp.indisponivel, false);
assert.strictEqual(res.dvp.media, 6);
assert.strictEqual(res.dvp.deltaPct, 20);
// L5 / L10 / L20 disponíveis (20 jogos > 3)
assert.strictEqual(res.taxas.l5.indisponivel, false);
assert.strictEqual(res.taxas.l10.indisponivel, false);
assert.strictEqual(res.taxas.l20.indisponivel, false);
assert.strictEqual(res.taxas.l20.total, 20);
// H2H com 3 confrontos = disponível
assert.strictEqual(res.taxas.h2h.indisponivel, false);
assert.strictEqual(res.taxas.h2h.total, 3);
// gráfico: 10 barras cronológicas (antigo → recente), todas hit
assert.strictEqual(res.serie.length, 10);
assert.ok(res.serie.every((b) => b.hit === true));
assert.strictEqual(res.serie[res.serie.length - 1].valor, 3); // último = jogo mais recente (serie[0] = 3)

/* ---------------- L20 / H2H indisponíveis ---------------- */

const pouco = calcularMelhorLinha({
  serie: [3, 4],
  h2h: [],
  linhas: LINHAS_POR_MERCADO.corners,
  matchup: "vs COR",
});
assert.strictEqual(pouco.indisponivel, false); // tem 2 jogos: escolhe linha, mas taxas curtas
assert.strictEqual(pouco.taxas.l20.indisponivel, true);
assert.strictEqual(pouco.taxas.l20.nota, "Amostra insuficiente");
assert.strictEqual(pouco.taxas.h2h.indisponivel, true, "H2H vazio → indisponível");

/* ---------------- sem histórico ---------------- */

const vazio = calcularMelhorLinha({ serie: [], h2h: [], linhas: [1.5, 2.5], matchup: "—" });
assert.strictEqual(vazio.indisponivel, true);
assert.strictEqual(vazio.linha, null);
assert.strictEqual(vazio.projecao, null);
assert.deepStrictEqual(vazio.serie, []);

/* ---------------- metadados de mercado ---------------- */

for (const m of MERCADOS_BEST_LINE) {
  assert.ok(LINHAS_POR_MERCADO[m.id], `mercado sem linhas candidatas: ${m.id}`);
  assert.ok(LINHAS_POR_MERCADO[m.id].length > 0);
}

/* ---------------- chaveBestLine (regressão: card não exibe dado de seleção velha) ---------------- */

// Seleção base reutilizada nas asserções abaixo.
const base = { matchId: "123", league: "premier-league", homeId: "h1", awayId: "a1", mercadoId: "corners", escopo: "casa", gatilho: 0 };

// Mesma seleção, mesma chave: o effect não refaz o fetch à toa.
assert.strictEqual(chaveBestLine({ ...base }), chaveBestLine({ ...base }), "mesma seleção → mesma chave");

// BUG QUE ISTO TRAVA: trocar de jogo (league/home/away) com o MESMO mercadoId
// tem de mudar a chave; senão o card mostra o número do jogo anterior.
for (const campo of ["league", "homeId", "awayId", "matchId"]) {
  const outra = chaveBestLine({ ...base, [campo]: "mudou" });
  assert.notStrictEqual(outra, chaveBestLine(base), `mudar ${campo} com mercadoId igual deveria mudar a chave`);
}

// Mercado, escopo e o gatilho do botão "Atualizar" também são parte da chave.
assert.notStrictEqual(chaveBestLine({ ...base, mercadoId: "goals" }), chaveBestLine(base));
assert.notStrictEqual(chaveBestLine({ ...base, escopo: "fora" }), chaveBestLine(base));
assert.notStrictEqual(chaveBestLine({ ...base, gatilho: 1 }), chaveBestLine(base), "refresh manual deveria mudar a chave");

console.log("bestLine: ok");
