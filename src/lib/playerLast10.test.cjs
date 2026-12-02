const assert = require("assert");
const { mediaUltimosJogos, aplicarMinutos, JANELA_PADRAO } = require("./playerLast10.js");

assert.strictEqual(JANELA_PADRAO, 10);

/* ---------------- média exclui quem não entrou ---------------- */

// 4 jogos (ordem: mais recente primeiro). 1 jogo sem entrar (valor NÃO conta).
const entradas = [
  { valor: 2, minutos: null, entrou: true, saiu: false, jogou: true },
  { valor: 1, minutos: 90, entrou: true, saiu: true, jogou: true },
  { valor: 9, minutos: null, entrou: false, saiu: false, jogou: false }, // banco: NÃO conta
  { valor: 3, minutos: null, entrou: true, saiu: false, jogou: true },
];
const r = mediaUltimosJogos(entradas, 10);
// média só de 2,1,3 = 2.0 (o 9 do banco fica fora)
assert.strictEqual(r.media, 2);
assert.strictEqual(r.amostra, 3);
assert.strictEqual(r.jogou, 3);
assert.strictEqual(r.naoJogou, 1);
assert.strictEqual(r.indisponivel, false);
assert.strictEqual(r.jogos.length, 4);

/* ---------------- minutos null = Indisponível (não assume 90) ---------------- */

const comMinutos = mediaUltimosJogos([
  { valor: 1, minutos: null, entrou: true, saiu: false, jogou: true },
  { valor: 1, minutos: 64, entrou: true, saiu: true, jogou: true },
]);
assert.strictEqual(comMinutos.jogos[0].minutos, null); // primeiro jogo sem minutos
assert.strictEqual(comMinutos.jogos[1].minutos, 64);
// e não inventou 90 onde a fonte não mandou minutos
assert.ok(comMinutos.jogos[0].minutos !== 90);

/* ---------------- jogo com valor null conta como jogou, mas não na média ---------------- */

const comNull = mediaUltimosJogos([
  { valor: null, minutos: 90, entrou: true, saiu: false, jogou: true }, // jogou, sem valor
  { valor: 2, minutos: 90, entrou: true, saiu: false, jogou: true },
]);
assert.strictEqual(comNull.amostra, 1); // só o 2
assert.strictEqual(comNull.jogou, 2);
assert.strictEqual(comNull.media, 2);

/* ---------------- janela: corta os mais antigos ---------------- */

const vinte = Array.from({ length: 20 }, (_, i) => ({
  valor: i === 0 ? 5 : 0, // o 5 é o mais recente
  minutos: null, entrou: true, saiu: false, jogou: true,
}));
const r10 = mediaUltimosJogos(vinte, 10);
assert.strictEqual(r10.jogos.length, 10);
assert.strictEqual(r10.media, 0.5); // 5 + nove zeros = 5/10

/* ---------------- sem base → indisponível ---------------- */

const vazio = mediaUltimosJogos([], 10);
assert.strictEqual(vazio.indisponivel, true);
assert.strictEqual(vazio.media, null);
assert.strictEqual(vazio.amostra, 0);
assert.deepStrictEqual(vazio.jogos, []);

const soBanco = mediaUltimosJogos([
  { valor: 4, minutos: null, entrou: false, saiu: false, jogou: false },
]);
assert.strictEqual(soBanco.indisponivel, true);
assert.strictEqual(soBanco.media, null);

// null-safe
assert.strictEqual(mediaUltimosJogos(null).indisponivel, true);
assert.strictEqual(mediaUltimosJogos(undefined).media, null);

/* ---------------- aplicarMinutos (API-Football) ---------------- */

const base = [
  { valor: 2, minutos: null, entrou: true, saiu: false, jogou: true }, // preenche
  { valor: 1, minutos: 90, entrou: true, saiu: true, jogou: true },   // NÃO sobrescreve
  { valor: null, minutos: null, entrou: null, saiu: null, jogou: false }, // não jogou: fica null
  { valor: 3, minutos: null, entrou: true, saiu: false, jogou: true }, // furo no array → null
];

const comApi = aplicarMinutos(base, [78, 12, 90, undefined]);
assert.strictEqual(comApi[0].minutos, 78);   // preencheu o que faltava
assert.strictEqual(comApi[1].minutos, 90);   // ESPN manda: não sobrescreve
assert.strictEqual(comApi[2].minutos, null); // jogo que não entrou continua null
assert.strictEqual(comApi[3].minutos, null); // sem posição na série → null
// não muta a entrada original
assert.strictEqual(base[0].minutos, null);

// valores inválidos são ignorados (nunca "-1 minuto", nunca NaN)
const invalidos = aplicarMinutos(
  [{ valor: 1, minutos: null, entrou: true, saiu: false, jogou: true }],
  [Number.NaN],
);
assert.strictEqual(invalidos[0].minutos, null);
const negativos = aplicarMinutos(
  [{ valor: 1, minutos: null, entrou: true, saiu: false, jogou: true }],
  [-5],
);
assert.strictEqual(negativos[0].minutos, null);

// série ausente/null → devolve tudo igual (sem inventar)
assert.deepStrictEqual(aplicarMinutos(base, null), base.map((j) => ({ ...j })));
assert.deepStrictEqual(aplicarMinutos(base, undefined), base.map((j) => ({ ...j })));

// e a média não muda por causa dos minutos (minuto não é métrica de aposta)
const rComMin = mediaUltimosJogos(comApi, 10);
const rSemMin = mediaUltimosJogos(base, 10);
assert.strictEqual(rComMin.media, rSemMin.media);
assert.strictEqual(rComMin.amostra, rSemMin.amostra);

console.log("playerLast10 ok");
