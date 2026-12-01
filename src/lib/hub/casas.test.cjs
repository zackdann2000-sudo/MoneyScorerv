/**
 * Testes de `src/lib/hub/casas.ts` — a regra que impede a lista de mostrar
 * "Consenso (Bzzoiro)" como se fosse uma casa de apostas.
 *
 * O bug era visível: a coluna de odd exibia `4,21Consenso (Bzzoiro)`. A odd do
 * agregado pode ser usada; o NOME, nunca.
 *
 *   ./scripts/unit-tests.sh casas
 */
const assert = require("node:assert/strict");
const { casaVisivel, ehAgregado, prioridadeCasa } = require("./casas.js");

let ok = 0;
const test = (nome, fn) => {
  try {
    fn();
    ok += 1;
    console.log(`  ✓ ${nome}`);
  } catch (e) {
    console.error(`  ✗ ${nome}`);
    console.error(`    ${e.message}`);
    process.exitCode = 1;
  }
};

test("agregação do Bzzoiro não é casa", () => {
  assert.equal(casaVisivel("Consenso (Bzzoiro)"), null);
  assert.equal(ehAgregado("Consenso (Bzzoiro)"), true);
});

test("outros rótulos de média também caem", () => {
  for (const nome of ["Média do mercado", "Average odds", "Melhor mercado", "bzzoiro-consenso", "  "]) {
    assert.equal(casaVisivel(nome), null, `deveria esconder: ${nome}`);
  }
});

test("casa real aparece com o nome como veio", () => {
  assert.equal(casaVisivel("Bet365"), "Bet365");
  assert.equal(casaVisivel("Pinnacle"), "Pinnacle");
  assert.equal(casaVisivel("Betano"), "Betano");
});

test("casa desconhecida mas real continua aparecendo", () => {
  assert.equal(casaVisivel("Casa Nova do Bairro"), "Casa Nova do Bairro");
});

test("ordem de preferência: conhecida > desconhecida > agregação", () => {
  const pinnacle = prioridadeCasa("Pinnacle");
  const bet365 = prioridadeCasa("Bet365");
  const desconhecida = prioridadeCasa("Casa Nova do Bairro");
  const agregado = prioridadeCasa("Consenso (Bzzoiro)");

  assert.ok(pinnacle < desconhecida, "Pinnacle deve vencer casa desconhecida");
  assert.ok(bet365 < desconhecida, "Bet365 deve vencer casa desconhecida");
  assert.ok(desconhecida < agregado, "qualquer casa real vence a agregação");
  assert.equal(agregado, 999);
});

test("entrada vazia é tratada como agregação (nunca vira selo de casa)", () => {
  assert.equal(prioridadeCasa(null), 999);
  assert.equal(prioridadeCasa(undefined), 999);
  assert.equal(casaVisivel(null), null);
});

console.log(`\n${ok} asserção(ões) verde(s) em casasHub`);
