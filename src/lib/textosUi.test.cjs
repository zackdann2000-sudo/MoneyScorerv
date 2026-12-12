/* Suíte: jargão do motor → português de tela (só troca termo, não número). */
const T = require("./textosUi.js");

let falhas = 0;
function ok(nome, cond, extra) {
  if (cond) return;
  falhas++;
  console.error("FALHOU:", nome, extra === undefined ? "" : JSON.stringify(extra));
}

const travado =
  "H2H travado: 2.10 por confronto contra 2.60 dos últimos 10 jogos — ajuste de 19% para baixo.";
const humano = T.humanizar(travado);
ok("troca 'H2H travado'", humano.includes("Histórico H2H equilibrado"), humano);
ok("não sobra o jargão", !/H2H travado/i.test(humano), humano);
ok("números preservados", humano.includes("2.10") && humano.includes("2.60") && humano.includes("19%"), humano);

ok("troca 'H2H aberto'", T.humanizar("H2H aberto: 3.1 por confronto").includes("Histórico H2H com gols"));
ok("texto sem jargão volta igual", T.humanizar("Over 2.5 a 61%.") === "Over 2.5 a 61%.");
ok("string vazia", T.humanizar("") === "");

if (falhas) {
  console.error(`\n${falhas} falha(s) em textosUi`);
  process.exit(1);
}
console.log("textosUi: ok");
