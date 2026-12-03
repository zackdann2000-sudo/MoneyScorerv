const assert = require("assert");
const { vereditar } = require("./vereditoEngine.js");
const { fatorAjusteGolsSofridos, MIN_FORCAS } = require("./forcaAdversario.js");

let seq = 0;
const jogo = (gf, ga, home = true) => {
  const g = { id: `g${++seq}`, date: "2026-05-01", league: "bra.1", home, gf, ga };
  return {
    ...g,
    opp: { id: "x", name: "Adversário", short: "ADV", logo: "" },
    res: gf > ga ? "V" : gf === ga ? "E" : "D",
    htGf: null,
    htGa: null,
    corners: null,
    fouls: null,
    yellow: null,
    red: null,
    offsides: null,
    sot: null,
    shots: null,
    poss: null,
    xgEst: null,
    oppCorners: null,
    oppSot: null,
    oppFouls: null,
    oppYellow: null,
    oppXgEst: null,
  };
};

/* Mandante goleador (3x1 nos últimos 5), visitante morno (1x1). */
const casa = [
  jogo(3, 1, true),
  jogo(3, 0, true),
  jogo(2, 1, true),
  jogo(4, 1, true),
  jogo(2, 0, true),
];
const fora = [
  jogo(1, 1, false),
  jogo(1, 2, false),
  jogo(1, 0, false),
  jogo(2, 1, false),
  jogo(0, 1, false),
];

const NEUTRO = [0.5, 0.5, 0.5, 0.5, 0.5];

const base = vereditar({ homeGames: casa, awayGames: fora, h2hGames: [] });
assert.ok(base, "sem forças o veredito continua existindo (compatibilidade)");
assert.strictEqual(base.ajusteAdversario.casa.aplicado, false);
assert.strictEqual(base.ajusteAdversario.fora.aplicado, false);

/* ---------- forças neutras = nenhum ajuste (bit a bit) ---------- */
const neutro = vereditar({ homeGames: casa, awayGames: fora, h2hGames: [], homeForcas: NEUTRO, awayForcas: NEUTRO });
assert.deepStrictEqual(neutro.probs, base.probs);
assert.strictEqual(neutro.ajusteAdversario.casa.ataque.fator, 1);
assert.strictEqual(neutro.ajusteAdversario.casa.defesa.fator, 1);
assert.strictEqual(neutro.ajusteAdversario.casa.aplicado, false);

/* ---------- forças ausentes/incompletas = nenhum ajuste ---------- */
const semForca = vereditar({
  homeGames: casa,
  awayGames: fora,
  h2hGames: [],
  homeForcas: [null, null, null, null, null],
  awayForcas: undefined,
});
assert.deepStrictEqual(semForca.probs, base.probs);
assert.strictEqual(semForca.ajusteAdversario.casa.aplicado, false);

const poucas = vereditar({
  homeGames: casa,
  awayGames: fora,
  h2hGames: [],
  homeForcas: [1, 0, null, null, null], // 2 forças < MIN_FORCAS
  awayForcas: NEUTRO,
});
assert.strictEqual(MIN_FORCAS, 3);
assert.deepStrictEqual(poucas.probs, base.probs);
assert.strictEqual(poucas.ajusteAdversario.casa.aplicado, false);
assert.strictEqual(poucas.ajusteAdversario.casa.ataque.cobertura, 2);

/* ---------- o mesmo 3x1 vale mais contra adversários fortes ---------- */
const FORTE = [1, 1, 1, 1, 1];
const FRACO = [0, 0, 0, 0, 0];

const contraForte = vereditar({ homeGames: casa, awayGames: fora, h2hGames: [], homeForcas: FORTE, awayForcas: NEUTRO });
const contraFraco = vereditar({ homeGames: casa, awayGames: fora, h2hGames: [], homeForcas: FRACO, awayForcas: NEUTRO });

// ataque contra o líder entra no teto (1.5); defesa sofrer do líder pesa 0.5
assert.strictEqual(contraForte.ajusteAdversario.casa.ataque.fator, 1.5);
assert.strictEqual(contraForte.ajusteAdversario.casa.defesa.fator, 0.5);
assert.strictEqual(contraForte.ajusteAdversario.casa.aplicado, true);
assert.strictEqual(contraForte.ajusteAdversario.casa.ataque.mediaForca, 1);

// ataque contra o lanterna vale 0.8; defesa sofrer do lanterna pesa 1.2
assert.strictEqual(contraFraco.ajusteAdversario.casa.ataque.fator, 0.8);
assert.strictEqual(contraFraco.ajusteAdversario.casa.defesa.fator, 1.2);
assert.strictEqual(contraFraco.ajusteAdversario.casa.aplicado, true);
assert.strictEqual(contraFraco.ajusteAdversario.casa.ataque.mediaForca, 0);

// a mesma forma produz expectativa de gols maior contra o forte
assert.ok(
  contraForte.lambdas.casa > contraFraco.lambdas.casa,
  `λ casa forte (${contraForte.lambdas.casa}) deveria superar o fraco (${contraFraco.lambdas.casa})`,
);
assert.ok(contraForte.probs.home > contraFraco.probs.home, "vitória do mandante sobe contra o forte");
// e o contrário do time: ajustar só pelo nome do adversário não muda o visitante
assert.deepStrictEqual(contraForte.ajusteAdversario.fora, contraFraco.ajusteAdversario.fora);

/* ---------- sinais coerentes: o espelho dos gols sofridos ---------- */
assert.strictEqual(fatorAjusteGolsSofridos(1), 0.5);
assert.strictEqual(fatorAjusteGolsSofridos(0), 1.2);

/* ---------- mistura de forças: média ponderada pela recência ---------- */
const misto = vereditar({
  homeGames: casa,
  awayGames: fora,
  h2hGames: [],
  homeForcas: [1, 0, 1, 0, 1],
  awayForcas: NEUTRO,
});
// pesos 1.5/1.5/1.5/1/1 sobre fatores 1.5/0.8/1.5/0.8/1.5 → 8.0/6.5 = 1.231
assert.strictEqual(misto.ajusteAdversario.casa.ataque.fator, 1.231);
// e o espelho: 0.5/1.2/0.5/1.2/0.5 → 5.0/6.5 = 0.769
assert.strictEqual(misto.ajusteAdversario.casa.defesa.fator, 0.769);
assert.ok(misto.lambdas.casa < contraForte.lambdas.casa);
assert.ok(misto.lambdas.casa > contraFraco.lambdas.casa);

/* ---------- o texto explica e nunca quebra ---------- */
assert.ok(/força dos adversários/i.test(contraForte.texto), "texto deve citar o ajuste quando aplicado");
assert.ok(!/NaN/.test(contraForte.texto));
assert.ok(!/força dos adversários/i.test(base.texto), "sem ajuste, o texto não pode prometer ajuste");
assert.ok(/Cruzando forma/.test(contraForte.texto), "texto mantém a explicação do cruzamento");

/* ---------- invariantes que não podem quebrar ---------- */
for (const v of [base, neutro, contraForte, contraFraco, misto]) {
  const soma = v.probs.home + v.probs.draw + v.probs.away;
  assert.ok(Math.abs(soma - 1) < 1e-3, `1X2 deve somar 1 (veio ${soma})`);
  assert.ok(Math.abs(v.probs.over25 + v.probs.under25 - 1) < 1e-9);
  assert.ok(v.lambdas.casa >= 0.3 && v.lambdas.casa <= 4.5);
  assert.ok(v.lambdas.fora >= 0.3 && v.lambdas.fora <= 4.5);
}

console.log(
  `✅ veredito × adversário ok — λ casa: líder ${contraForte.lambdas.casa} > misto ${misto.lambdas.casa} > lanterna ${contraFraco.lambdas.casa}`,
);

/* ---------- knob de intensidade: 0 desliga, 0.5 meia amplitude, 2 dobra ---------- */
const intZero = vereditar({
  homeGames: casa,
  awayGames: fora,
  h2hGames: [],
  homeForcas: FORTE,
  awayForcas: NEUTRO,
  intensidadeAdversario: 0,
});
assert.deepStrictEqual(intZero.probs, base.probs, "intensidade 0 = nenhum ajuste (bit a bit)");
assert.strictEqual(intZero.ajusteAdversario.casa.aplicado, false);

const intMeio = vereditar({
  homeGames: casa,
  awayGames: fora,
  h2hGames: [],
  homeForcas: FORTE,
  awayForcas: NEUTRO,
  intensidadeAdversario: 0.5,
});
assert.strictEqual(intMeio.ajusteAdversario.casa.ataque.fator, 1.25);
assert.strictEqual(intMeio.ajusteAdversario.casa.defesa.fator, 0.75);
assert.ok(intMeio.lambdas.casa > base.lambdas.casa);
assert.ok(intMeio.lambdas.casa < contraForte.lambdas.casa);

const intDobro = vereditar({
  homeGames: casa,
  awayGames: fora,
  h2hGames: [],
  homeForcas: FRACO,
  awayForcas: NEUTRO,
  intensidadeAdversario: 2,
});
assert.strictEqual(intDobro.ajusteAdversario.casa.ataque.fator, 0.6);
assert.strictEqual(intDobro.ajusteAdversario.casa.defesa.fator, 1.4);
assert.ok(intDobro.lambdas.casa < contraFraco.lambdas.casa);

// intensidade inválida cai no padrão (1), nunca em número arbitrário
const intLixo = vereditar({
  homeGames: casa,
  awayGames: fora,
  h2hGames: [],
  homeForcas: FORTE,
  awayForcas: NEUTRO,
  intensidadeAdversario: Number.NaN,
});
assert.deepStrictEqual(intLixo.probs, contraForte.probs);
