const assert = require("assert");
const {
  FATOR_MIN,
  FATOR_MAX,
  FORCA_NEUTRA,
  MIN_FORCAS,
  MIN_TIMES_TABELA,
  normalizarIntensidade,
  INTENSIDADE_PADRAO,
  INTENSIDADE_MAX,
  forcaPorPPG,
  forcasDaTabela,
  forcaDoTime,
  fatorPorForca,
  fatorAjusteAdversario,
  fatorAjusteGolsSofridos,
  pontosAjustados,
} = require("./forcaAdversario.js");

/* ---------------- constantes do contrato ---------------- */
assert.strictEqual(FATOR_MIN, 0.8);
assert.strictEqual(FATOR_MAX, 1.5);
assert.strictEqual(FORCA_NEUTRA, 0.5);
assert.strictEqual(MIN_FORCAS, 3);
assert.strictEqual(MIN_TIMES_TABELA, 4);

/* ---------------- normalização PPG → força 0..1 ---------------- */
assert.strictEqual(forcaPorPPG(2.0, 1.0, 3.0), 0.5);
assert.strictEqual(forcaPorPPG(3.0, 1.0, 3.0), 1);
assert.strictEqual(forcaPorPPG(1.0, 1.0, 3.0), 0);
// fora dos extremos é clampado, não extrapolado
assert.strictEqual(forcaPorPPG(9.0, 1.0, 3.0), 1);
assert.strictEqual(forcaPorPPG(-1.0, 1.0, 3.0), 0);
// liga sem faixa (todos iguais) → neutro, não inventa hierarquia
assert.strictEqual(forcaPorPPG(2.0, 2.0, 2.0), FORCA_NEUTRA);
assert.strictEqual(forcaPorPPG(NaN, 1.0, 3.0), FORCA_NEUTRA);

/* ---------------- tabela → mapa de forças ---------------- */
// menos times que o mínimo: não há liga para relativizar
const pequena = forcasDaTabela([
  { teamId: "1", name: "A", gp: 10, pts: 30 },
  { teamId: "2", name: "B", gp: 10, pts: 0 },
  { teamId: "3", name: "C", gp: 10, pts: 15 },
]);
assert.strictEqual(pequena.times, 0);
assert.strictEqual(pequena.porId.size, 0);
assert.strictEqual(forcaDoTime(pequena, { id: "1" }), null);

const tabela = [
  { teamId: "1", name: "Líder FC", gp: 10, pts: 30 },
  { teamId: "2", name: "Segundo", gp: 10, pts: 25 },
  { teamId: "3", name: "Terceiro", gp: 10, pts: 20 },
  { teamId: "4", name: "Quarto", gp: 10, pts: 10 },
  { teamId: "5", name: "Quinto", gp: 10, pts: 5 },
  { teamId: "6", name: "Lanterna", gp: 10, pts: 0 },
];
const mapa = forcasDaTabela(tabela);
assert.strictEqual(mapa.times, 6);
assert.strictEqual(mapa.minPPG, 0);
assert.strictEqual(mapa.maxPPG, 3);
assert.strictEqual(forcaDoTime(mapa, { id: "1" }), 1);
assert.strictEqual(forcaDoTime(mapa, { id: "6" }), 0);
assert.strictEqual(forcaDoTime(mapa, { id: "3" }), 0.667);
// fallback por nome normalizado (acento/caixa não quebram)
assert.strictEqual(forcaDoTime(mapa, { name: "lider fc" }), 1);
assert.strictEqual(forcaDoTime(mapa, { id: "nao-existe", name: "LANTERNA" }), 0);
// time sem jogos fica fora: 0 pontos em 0 jogos é ausência de dado, não fraqueza
const comZeroJogos = forcasDaTabela([
  ...tabela,
  { teamId: "7", name: "Sem jogos", gp: 0, pts: 0 },
]);
assert.strictEqual(comZeroJogos.times, 6);
assert.strictEqual(forcaDoTime(comZeroJogos, { id: "7" }), null);
// desconhecido é null, nunca 0.5
assert.strictEqual(forcaDoTime(mapa, null), null);
assert.strictEqual(forcaDoTime(null, { id: "1" }), null);

/* ---------------- multiplicador (0.8 → 1.0 → 1.5) ---------------- */
assert.strictEqual(fatorPorForca(0), FATOR_MIN);
assert.strictEqual(fatorPorForca(FORCA_NEUTRA), 1);
assert.strictEqual(fatorPorForca(1), FATOR_MAX);
assert.strictEqual(fatorPorForca(0.75), 1.25);
assert.strictEqual(fatorPorForca(0.25), 0.9);
// sem força do adversário: neutro, nada muda
assert.strictEqual(fatorPorForca(null), 1);
assert.strictEqual(fatorPorForca(undefined), 1);
assert.strictEqual(fatorPorForca(NaN), 1);

/* ---------------- O PONTO DO PEDIDO: o peso da vitória muda com o adversário ---------------- */
// vitória (3 pontos) contra o líder vale 150%; contra o lanterna vale 80%
assert.strictEqual(fatorAjusteAdversario("V", 1), 1.5);
assert.strictEqual(fatorAjusteAdversario("V", 0), 0.8);
assert.strictEqual(pontosAjustados("V", 1), 4.5);
assert.strictEqual(pontosAjustados("V", 0), 2.4);
assert.ok(pontosAjustados("V", 1) > pontosAjustados("V", 0.5));
assert.ok(pontosAjustados("V", 0.5) > pontosAjustados("V", 0));
// os 3 pontos crus são os mesmos: o que muda é o peso
assert.ok(pontosAjustados("V", 1) > 3 && pontosAjustados("V", 0) < 3);

// empate com o líder vale mais que empate com o lanterna (metade do efeito)
assert.strictEqual(fatorAjusteAdversario("E", 1), 1.25);
assert.strictEqual(fatorAjusteAdversario("E", 0), 0.9);
assert.strictEqual(pontosAjustados("E", 1), 1.25);
assert.ok(pontosAjustados("E", 1) > pontosAjustados("E", 0.5));

// derrota é o espelho: cair contra o líder dói menos que cair contra o lanterna
assert.strictEqual(fatorAjusteAdversario("D", 1), 0.5);
assert.strictEqual(fatorAjusteAdversario("D", 0), 1.2);
assert.ok(fatorAjusteAdversario("D", 1) < fatorAjusteAdversario("D", 0));
assert.strictEqual(pontosAjustados("D", 1), 0);

// gols sofridos: sofrer do líder pesa menos
assert.strictEqual(fatorAjusteGolsSofridos(1), 0.5);
assert.strictEqual(fatorAjusteGolsSofridos(0), 1.2);
assert.strictEqual(fatorAjusteGolsSofridos(0.5), 1);

// resultado desconhecido/sem força não inventa nada
assert.strictEqual(fatorAjusteAdversario("V", null), 1);

console.log("✅ forcaAdversario ok — vitória 3pts vale 4.5 contra o líder e 2.4 contra o lanterna");

/* ---------------- knob de intensidade (default 1 = regra cheia) ---------------- */
assert.strictEqual(INTENSIDADE_PADRAO, 1);
assert.strictEqual(INTENSIDADE_MAX, 2);
assert.strictEqual(normalizarIntensidade(undefined), 1);
assert.strictEqual(normalizarIntensidade(Number.NaN), 1);
assert.strictEqual(normalizarIntensidade(-1), 0, "negativo viraria inversão de sinal → clampado em 0");
assert.strictEqual(normalizarIntensidade(9), 2, "acima do teto → 2");

// intensidade 1 reproduz a regra cheia
assert.strictEqual(fatorPorForca(1, 1), 1.5);
assert.strictEqual(fatorPorForca(0, 1), 0.8);
// intensidade 0 desliga o ajuste em QUALQUER força
for (const f of [0, 0.25, 0.5, 0.75, 1]) {
  assert.strictEqual(fatorPorForca(f, 0), 1, `intensidade 0 deve ser neutra (força ${f})`);
  assert.strictEqual(fatorAjusteAdversario("V", f, 0), 1);
  assert.strictEqual(fatorAjusteGolsSofridos(f, 0), 1);
  assert.strictEqual(pontosAjustados("V", f, 0), 3);
}
// metade da amplitude
assert.strictEqual(fatorPorForca(1, 0.5), 1.25);
assert.strictEqual(fatorPorForca(0, 0.5), 0.9);
assert.strictEqual(pontosAjustados("V", 1, 0.5), 3.75);
// dobro da amplitude (teto do knob)
assert.strictEqual(fatorPorForca(1, 2), 2);
assert.strictEqual(fatorPorForca(0, 2), 0.6);
assert.strictEqual(pontosAjustados("V", 1, 2), 6);
// derrota continua sendo o espelho em qualquer intensidade
assert.strictEqual(fatorAjusteAdversario("D", 1, 0.5), 0.75);
assert.strictEqual(fatorAjusteAdversario("D", 0, 0.5), 1.1);
