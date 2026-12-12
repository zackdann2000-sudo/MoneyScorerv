/* Suíte: filtro de valor mínimo da UI (prob > 90% com preço baixo fica fora). */
const V = require("./valorExibicao.js");

let falhas = 0;
function ok(nome, cond, extra) {
  if (cond) return;
  falhas++;
  console.error("FALHOU:", nome, extra === undefined ? "" : JSON.stringify(extra));
}

// ---------- odd justa ----------
// mesma régua do rodapé do app: 1 / (taxa − 6%)
ok("justa de 50%", V.oddJustaDe(0.5) === 2.27, V.oddJustaDe(0.5));
ok("justa de 100% é 1.06", V.oddJustaDe(1) === 1.06, V.oddJustaDe(1));
ok("justa sem prob", V.oddJustaDe(null) === null);
ok("justa com prob abaixo da margem", V.oddJustaDe(0.05) === null);

// ---------- o caso que motivou o filtro ----------
ok("100% @1.05 escondido", V.semValor(1, 1.05) === true);
ok("99% @1.05 escondido", V.semValor(0.99, 1.05) === true);
ok("100% sem odd escondido", V.semValor(1, null) === true);
ok("96% sem odd escondido (justa 1.11)", V.semValor(0.96, null) === true);

// ---------- acerto alto com preço bom continua na tela ----------
ok("96% @1.20 com EV +15% fica", V.semValor(0.96, 1.2) === false);
ok("95% @1.25 fica", V.semValor(0.95, 1.25) === false);

// ---------- abaixo do teto de 90% nada é escondido ----------
ok("90% @1.02 (limite) não filtra", V.semValor(0.9, 1.02) === false);
ok("88% @1.10 não filtra", V.semValor(0.88, 1.1) === false);
ok("62% @1.95 não filtra", V.semValor(0.62, 1.95) === false);
ok("prob ausente não filtra", V.semValor(null, 1.5) === false);

// ---------- contraparte em porcentagem (Daniel Tips) ----------
ok("pct 100 escondido", V.semValorPct(100) === true);
ok("pct 92 escondido", V.semValorPct(92) === true);
ok("pct 84 fica", V.semValorPct(84) === false);
ok("pct null não filtra", V.semValorPct(null) === false);

// ---------- fronteira: 90% é o teto, "odd justa abaixo de 1,19" é a régua ----------
ok("justa de 90% é 1.19", V.oddJustaDe(0.9) === 1.19, V.oddJustaDe(0.9));
ok("92% @1.30 com EV +19,6% fica", V.semValor(0.92, 1.3) === false);
ok("92% @1.18 escondido", V.semValor(0.92, 1.18) === true);

if (falhas) {
  console.error(`\n${falhas} falha(s) em valorExibicao`);
  process.exit(1);
}
console.log("valorExibicao: ok");
