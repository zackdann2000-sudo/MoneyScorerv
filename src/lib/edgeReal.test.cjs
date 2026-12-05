/**
 * Testes de `src/lib/edgeReal.ts` — o "VS Mercado" (modelo × Pinnacle).
 *
 *   ./scripts/unit-tests.sh edgeReal
 *
 * O que precisa continuar verdadeiro:
 *   1. sem odd → mercado fora (nada de edge contra zero);
 *   2. implícita é 1/odd bruta (o pior caso, com margem);
 *   3. edge = probModelo − implícita, em p.p., e o sinal importa;
 *   4. ordenação entrega o melhor edge primeiro;
 *   5. movimento de linha só entra pelo `mercadoDivergencia` (sem abertura = neutro).
 */
const assert = require("node:assert/strict");
const E = require("./edgeReal.js");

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

const probs = { home: 0.62, draw: 0.24, away: 0.14, over25: 0.55, btts: 0.5 };

/* ------------------------------- a conta -------------------------------- */

test("Pinnacle 1.85 e modelo 62% → implícita 54,1% e edge +7,9 p.p.", () => {
  const m = E.edgeDoMercado({ id: "home", probModelo: 0.62, odd: 1.85 });
  assert.ok(m);
  assert.equal(m.rotulo, "Vitória da casa");
  assert.equal(m.implicita, 54.1); // 1/1.85
  assert.equal(m.probModelo, 62);
  assert.equal(m.edgePP, 7.9);
  assert.equal(m.temValor, true);
});

test("edge negativo aparece como negativo (modelo abaixo do preço)", () => {
  const m = E.edgeDoMercado({ id: "away", probModelo: 0.14, odd: 8.0 });
  assert.ok(m);
  assert.equal(m.implicita, 12.5);
  assert.equal(m.edgePP, 1.5);
  const pior = E.edgeDoMercado({ id: "away", probModelo: 0.1, odd: 5.0 });
  assert.equal(pior.edgePP, -10);
  assert.equal(pior.temValor, false);
});

test("sem odd, odd inválida ou prob fora de 0..1 → null", () => {
  assert.equal(E.edgeDoMercado({ id: "home", probModelo: 0.6, odd: null }), null);
  assert.equal(E.edgeDoMercado({ id: "home", probModelo: 0.6, odd: 1.0 }), null);
  assert.equal(E.edgeDoMercado({ id: "home", probModelo: 0.6, odd: 0 }), null);
  assert.equal(E.edgeDoMercado({ id: "home", probModelo: 0, odd: 2.0 }), null);
  assert.equal(E.edgeDoMercado({ id: "home", probModelo: 1, odd: 2.0 }), null);
});

test("limiar de 2 p.p. decide o selo de valor", () => {
  // 1.90 → 52.6% : modelo 54.0 = +1.4 p.p. (não é valor)
  const quase = E.edgeDoMercado({ id: "home", probModelo: 0.54, odd: 1.9 });
  assert.equal(quase.temValor, false);
  // modelo 55.0 = +2.4 p.p. (é valor)
  const passa = E.edgeDoMercado({ id: "home", probModelo: 0.55, odd: 1.9 });
  assert.equal(passa.temValor, true);
});

/* ------------------------------ a montagem ------------------------------ */

test("mercado sem âncora simplesmente não aparece", () => {
  const lista = E.mercadosComEdge(probs, { home: 1.85, btts: null });
  assert.equal(lista.length, 1);
  assert.equal(lista[0].id, "home");
});

test("sem modelo (probs null) a lista é vazia", () => {
  assert.deepEqual(E.mercadosComEdge(null, { home: 1.85 }), []);
  assert.deepEqual(E.mercadosComEdge(undefined, { home: 1.85 }), []);
});

test("ordena pelo maior edge e melhorEdge devolve o primeiro", () => {
  const lista = E.mercadosComEdge(probs, {
    home: 2.6, // 38.5% × 62%  → +23.5
    draw: 3.0, // 33.3% × 24%  → −9.3
    away: 9.0, // 11.1% × 14%  → +2.9
    over25: 2.0, // 50% × 55%    → +5.0
    btts: 1.8, // 55.6% × 50%  → −5.6
  });
  assert.equal(lista.length, 5);
  assert.equal(lista[0].id, "home");
  assert.equal(E.melhorEdge(lista).id, "home");
  assert.equal(E.melhorEdge([]), null);
  // ordem decrescente de edge
  for (let i = 1; i < lista.length; i += 1) {
    assert.ok(lista[i - 1].edgePP >= lista[i].edgePP);
  }
});

/* --------------------------- linha em fuga ------------------------------ */

test("sem abertura, o movimento fica neutro (não inventa mercado a favor)", () => {
  const m = E.edgeDoMercado({ id: "home", probModelo: 0.62, odd: 2.5 });
  assert.equal(m.divergencia.direcao, "sem_dado");
  assert.equal(m.divergencia.aviso, null);
});

test("com abertura, a leitura vem do mercadoDivergencia", () => {
  const m = E.edgeDoMercado({ id: "home", probModelo: 0.62, odd: 3.1, abertura: 2.5 });
  assert.equal(m.divergencia.direcao, "contra");
  assert.ok(m.divergencia.aviso.includes("Pinnacle"));
  assert.equal(m.divergencia.aplicada, true);
});

test("nota de método não cita concorrente (comparação nomeada é passivo)", () => {
  assert.ok(E.NOTA_METODO.includes("Dixon-Coles"));
  assert.ok(!/sports\s*alert/i.test(E.NOTA_METODO));
});

console.log(`\n${ok} verificação(ões) passaram`);
