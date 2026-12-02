const assert = require("assert");
const {
  normalizarNome,
  diaDe,
  diferencaDias,
  chaveJogador,
  casarMinutos,
} = require("./playerMinutes.js");

/* ---------------- normalização de nome ---------------- */

assert.strictEqual(normalizarNome("Vinícius Júnior"), "viniciusjunior");
assert.strictEqual(normalizarNome("  Arrascaeta "), "arrascaeta");
assert.strictEqual(normalizarNome(null), "");

/* ---------------- datas ---------------- */

assert.strictEqual(diaDe("2026-03-08T22:30:00Z"), "2026-03-08");
assert.strictEqual(diaDe("2026-03-08"), "2026-03-08");
assert.strictEqual(diaDe(""), null);
assert.strictEqual(diaDe(null), null);

assert.strictEqual(diferencaDias("2026-03-08", "2026-03-08"), 0);
assert.strictEqual(diferencaDias("2026-03-08", "2026-03-09"), 1); // fuso
assert.strictEqual(diferencaDias("2026-03-08", "2026-03-11"), 3);
assert.strictEqual(diferencaDias(null, "2026-03-11"), null);

/* ---------------- chave do jogador ---------------- */

assert.strictEqual(chaveJogador("Pedro", ["pedro", "arrascaeta"]), "pedro");
// nome só com parte do nome conhecido, e ÚNICO → casa
assert.strictEqual(chaveJogador("Giorgian De Arrascaeta", ["arrascaeta"]), "arrascaeta");
// ambíguo → null (não adivinha)
assert.strictEqual(chaveJogador("Vinicius", ["vinicius junior", "vinicius tobias"]), null);
assert.strictEqual(chaveJogador("", ["pedro"]), null);

/* ---------------- casamento por data ---------------- */

const payload = {
  teamId: "127",
  teamName: "Flamengo",
  season: 2024,
  janela: 6,
  jogos: [
    { data: "2026-03-01", fixture: 1, minutos: { pedro: 90, arrascaeta: 64 } },
    { data: "2026-03-08", fixture: 2, minutos: { pedro: 77 } },
  ],
};

const jogos = [
  { data: "2026-03-08T20:00:00Z", adversario: "FLU" }, // casa exato
  { data: "2026-03-01T23:30:00Z", adversario: "PAL" }, // casa exato
  { data: "2026-02-20T20:00:00Z", adversario: "BOT" }, // fora da janela → null
];

const mins = casarMinutos(jogos, payload, "Pedro");
assert.deepStrictEqual(mins, [77, 90, null]);

// jogador ausente da fixture → null (não inventa)
assert.deepStrictEqual(casarMinutos(jogos, payload, "Gabigol"), [null, null, null]);

// payload vazio / nulo / jogo sem data → tudo null, sem estourar
assert.deepStrictEqual(casarMinutos(jogos, null, "Pedro"), [null, null, null]);
assert.deepStrictEqual(casarMinutos(jogos, { jogos: [] }, "Pedro"), [null, null, null]);
assert.deepStrictEqual(
  casarMinutos([{ adversario: "PAL" }], payload, "Pedro"),
  [null],
);

// tolerância de ±1 dia (fuso entre provedores) e prefere a data mais próxima
const deslocado = {
  ...payload,
  jogos: [
    { data: "2026-03-09", fixture: 1, minutos: { pedro: 45 } },
    { data: "2026-03-08", fixture: 2, minutos: { pedro: 80 } },
  ],
};
assert.deepStrictEqual(casarMinutos([{ data: "2026-03-08T22:00:00Z" }], deslocado, "Pedro"), [80]);

// minuto 0 ou inválido nunca é usado como verdade
const zero = {
  ...payload,
  jogos: [{ data: "2026-03-08", fixture: 2, minutos: { pedro: 0 } }],
};
assert.deepStrictEqual(casarMinutos([{ data: "2026-03-08" }], zero, "Pedro"), [null]);

console.log("playerMinutes ok");
