#!/usr/bin/env node
/**
 * Testes de src/lib/contaDoPick.ts — a aritmética do "Confira a conta".
 *
 *   npx tsc src/lib/contaDoPick.ts --target es2022 --module commonjs \
 *     --outDir .ctbuild --skipLibCheck
 *   cp src/lib/contaDoPick.test.cjs .ctbuild/ && node .ctbuild/contaDoPick.test.cjs
 *
 * Ou: ./scripts/unit-tests.sh contaDoPick
 *
 * O que se prova aqui:
 *   1. O exemplo que a UI promete: odd 1.85 + 62% → 54% implícito e EV +14.7%.
 *   2. Sem odd ou sem probabilidade devolve `null` — a UI não inventa conta.
 *   3. Odd justa só aparece quando veio pronta (par de mercado).
 *   4. A frase `resumo` sai exatamente no formato combinado.
 *   5. A leitura muda de tom nos cortes de 5% e 15%.
 */
const { contaDoPick, leituraConta } = require("./contaDoPick.js");

let ok = 0;
const falhas = [];
function check(nome, r, e) {
  const a = JSON.stringify(r), b = JSON.stringify(e);
  if (a === b) { ok++; console.log(`✅ ${nome}`); }
  else { falhas.push(nome); console.log(`❌ ${nome} → ${a}, esperava ${b}`); }
}
function perto(nome, r, min, max) {
  if (typeof r === "number" && r >= min && r <= max) { ok++; console.log(`✅ ${nome} (${r})`); }
  else { falhas.push(nome); console.log(`❌ ${nome} → ${r}, esperava entre ${min} e ${max}`); }
}
function contem(nome, texto, trecho) {
  if (typeof texto === "string" && texto.includes(trecho)) { ok++; console.log(`✅ ${nome}`); }
  else { falhas.push(nome); console.log(`❌ ${nome} → ${JSON.stringify(texto)}, esperava conter ${JSON.stringify(trecho)}`); }
}

console.log("\n— 1. o exemplo do pedido do produto —");
{
  const c = contaDoPick({ odd: 1.85, probModelo: 0.62, fonteOdd: "Pinnacle" });
  if (!c) { falhas.push("conta deveria existir"); console.log("❌ conta deveria existir"); }
  else {
    perto("odd preservada", c.odd, 1.85, 1.85);
    perto("prob implícita = 1/1.85", c.probImplicita, 0.5404, 0.5406);
    check("prob modelo preservada", c.probModelo, 0.62);
    perto("edge ≈ +8.0 p.p.", c.edge * 100, 7.9, 8.1);
    perto("EV ≈ +14.7%", c.evPct, 14.6, 14.8);
    // RETRATO: a frase que vai para a tela.
    check(
      "resumo no formato combinado",
      c.resumo,
      "Odd 1.85 (Prob. Implícita: 54%) vs Nossa Probabilidade: 62% (EV: +14.7%)",
    );
    // E a fórmula existe em texto, para o usuário refazer.
    contem("conta da prob implícita exposta", c.etapas[1].conta, "1 ÷ 1.85");
    contem("conta do EV exposta", c.etapas[4].conta, "(0.62 × 1.85) − 1");
    check("5 etapas sem odd justa", c.etapas.length, 5);
    check("sem odd justa → null (não inventa)", c.oddJusta, null);
    check("sem margem → null", c.margemMercado, null);
  }
}

console.log("\n— 2. dados insuficientes nunca viram número —");
{
  check("odd inválida (1.0)", contaDoPick({ odd: 1, probModelo: 0.6 }), null);
  check("odd inválida (0)", contaDoPick({ odd: 0, probModelo: 0.6 }), null);
  check("odd NaN", contaDoPick({ odd: NaN, probModelo: 0.6 }), null);
  check("sem probabilidade", contaDoPick({ odd: 1.9, probModelo: 0 }), null);
  check("probabilidade > 1", contaDoPick({ odd: 1.9, probModelo: 1.2 }), null);
  check("probabilidade NaN", contaDoPick({ odd: 1.9, probModelo: NaN }), null);
}

console.log("\n— 3. odd justa e margem, quando o mercado é par —");
{
  const c = contaDoPick({
    odd: 1.9,
    probModelo: 0.6,
    oddJusta: 2.0,
    margemMercado: 0.051,
    fonteOdd: "Pinnacle",
  });
  if (!c) { falhas.push("conta deveria existir"); console.log("❌ conta deveria existir"); }
  else {
    check("odd justa preservada", c.oddJusta, 2);
    perto("prob justa = 1/2.00", c.probJusta, 0.5, 0.5);
    perto("margem preservada", c.margemMercado, 0.051, 0.051);
    check("6 etapas com odd justa", c.etapas.length, 6);
    contem("margem aparece na conta", c.etapas[5].conta, "5.1%");
  }
  // Odd justa absurda (≤ 1) é descartada, não exibida.
  const ruim = contaDoPick({ odd: 1.9, probModelo: 0.6, oddJusta: 0.9 });
  check("odd justa ≤ 1 descartada", ruim && ruim.oddJusta, null);
}

console.log("\n— 4. EV negativo mantém o sinal —");
{
  const c = contaDoPick({ odd: 1.5, probModelo: 0.5 });
  if (!c) { falhas.push("conta deveria existir"); console.log("❌ conta deveria existir"); }
  else {
    perto("EV negativo", c.evPct, -25, -25);
    contem("resumo mostra o sinal negativo", c.resumo, "EV: -25.0%");
    check("nenhum '+' indevido", c.resumo.includes("+"), false);
  }
}

console.log("\n— 5. leitura em três tons —");
{
  check("tom bom a partir de 15%", leituraConta(15).tom, "bom");
  check("tom medio entre 5 e 15", leituraConta(5).tom, "medio");
  check("tom medio em 14.9", leituraConta(14.9).tom, "medio");
  check("tom fraco abaixo de 5", leituraConta(4.9).tom, "fraco");
  check("tom fraco no negativo", leituraConta(-3).tom, "fraco");
}

console.log("\n— 6. fonte da odd na tela —");
{
  const c = contaDoPick({ odd: 2.1, probModelo: 0.55, fonteOdd: "Pinnacle" });
  contem("cita a âncora", c && c.etapas[0].conta, "Pinnacle");
  const semFonte = contaDoPick({ odd: 2.1, probModelo: 0.55 });
  contem("sem fonte vira 'mercado'", semFonte && semFonte.etapas[0].conta, "mercado");
}

console.log(`\n${ok} passaram, ${falhas.length} falharam`);
if (falhas.length) {
  console.log("Falharam:", falhas.join(", "));
  process.exit(1);
}
