/**
 * Testes do Motor de Risco de Rotação (`lib/riscoRotacao`) — "trap game".
 *
 * O que este arquivo prova:
 *  1. Sem jogo de alta prioridade no calendário, o risco é BAIXO e o fator é 1,00.
 *  2. Jogo de mata-mata de Champions em 3 dias → ALTO (−18%).
 *  3. Fase de grupos importante / competição prioritária em 3–4 dias → MÉDIO (−10%).
 *  4. Jogo em 7 dias (descanso de verdade) → BAIXO: o motor não mexe em nada.
 *  5. O jogo ATUAL já é o mata-mata decisivo → ninguém poupa: BAIXO.
 *  6. Jogo normal da liga em 2 dias não é trap game (BAIXO).
 *  7. O `runModel` aplica o fator no λ do lado certo e não no outro.
 */
const assert = require("assert");
const {
  calcularRiscoRotacao,
  ajusteDeRotacao,
  diasEntre,
  prioridadeAlta,
  ehMataMata,
  mercadosDoRisco,
  semRisco,
  FATOR_ALTO,
  FATOR_MEDIO,
} = require("./riscoRotacao.js");
const { runModel } = require("./model.js");

const DIA = 86400000;
const base = Date.UTC(2026, 2, 7, 19, 0, 0); // sábado, 19h UTC
const em = (dias) => new Date(base + dias * DIA).toISOString();

const ligaEspanhola = { data: em(0), competicao: "LaLiga", fase: null };

/* ---------------- leituras básicas ---------------- */

assert.strictEqual(diasEntre(em(0), em(3)), 3);
assert.strictEqual(diasEntre(em(0), em(0)), 0);
assert.strictEqual(diasEntre("lixo", em(1)), null);

assert.strictEqual(prioridadeAlta("UEFA Champions League"), true);
assert.strictEqual(prioridadeAlta("CONMEBOL Libertadores"), true);
assert.strictEqual(prioridadeAlta("LaLiga"), false);
assert.strictEqual(prioridadeAlta(""), false);
assert.strictEqual(prioridadeAlta(null), false);

assert.strictEqual(ehMataMata("Round of 16"), true);
assert.strictEqual(ehMataMata("Quarter-finals"), true);
assert.strictEqual(ehMataMata("Semi-finals"), true);
assert.strictEqual(ehMataMata("Group Stage"), false);
assert.strictEqual(ehMataMata(null), false);

/* ---------------- 1. sem jogo decisivo ---------------- */

const semNada = calcularRiscoRotacao(ligaEspanhola, []);
assert.strictEqual(semNada.nivel, "baixo");
assert.strictEqual(semNada.fator, 1);
assert.deepStrictEqual(semNada.mercados, []);
assert.strictEqual(semNada.dias, null);

const semPrioridade = calcularRiscoRotacao(ligaEspanhola, [
  { data: em(3), competicao: "Copa del Rey" },
  { data: em(4), competicao: "LaLiga" },
]);
assert.strictEqual(semPrioridade.nivel, "baixo", "jogo normal no meio da semana não é trap game");
assert.strictEqual(semPrioridade.fator, 1);

/* ---------------- 2. mata-mata de Champions em 3 dias → ALTO ---------------- */

const alto = calcularRiscoRotacao(ligaEspanhola, [
  { data: em(3), competicao: "UEFA Champions League", fase: "Round of 16" },
]);
assert.strictEqual(alto.nivel, "alto");
assert.strictEqual(alto.fator, FATOR_ALTO);
assert.strictEqual(alto.dias, 3);
assert.strictEqual(alto.mataMata, true);
assert.strictEqual(alto.competicao, "UEFA Champions League");
assert.ok(alto.mercados.some((m) => /^Under gols/.test(m)), "rotação prioriza Under");
assert.ok(alto.mercados.some((m) => /Handicap asiático/.test(m)));
assert.ok(alto.mercados.some((m) => /Dupla chance/.test(m)));
assert.ok(/−18%/.test(alto.explicacao), `explicação deve citar −18%: ${alto.explicacao}`);

// 2 dias também é ALTO (mata-mata em cima)
const alto2 = calcularRiscoRotacao(ligaEspanhola, [
  { data: em(2), competicao: "CONMEBOL Libertadores", fase: "Oitavas de final" },
]);
assert.strictEqual(alto2.nivel, "alto");
assert.strictEqual(alto2.dias, 2);

/* ---------------- 3. fase de grupos em 4 dias → MÉDIO ---------------- */

const medio = calcularRiscoRotacao(ligaEspanhola, [
  { data: em(4), competicao: "UEFA Champions League", fase: "Group Stage" },
]);
assert.strictEqual(medio.nivel, "medio");
assert.strictEqual(medio.fator, FATOR_MEDIO);
assert.strictEqual(medio.mataMata, false);
assert.ok(/−10%/.test(medio.explicacao));

// competição prioritária sem fase publicada e em 4 dias → MÉDIO por prudência
const medioSemFase = calcularRiscoRotacao(ligaEspanhola, [
  { data: em(4), competicao: "UEFA Europa League" },
]);
assert.strictEqual(medioSemFase.nivel, "medio");

// mata-mata em 4 dias (não 3) → MÉDIO, não ALTO
const mataMata4 = calcularRiscoRotacao(ligaEspanhola, [
  { data: em(4), competicao: "UEFA Champions League", fase: "Quarter-finals" },
]);
assert.strictEqual(mataMata4.nivel, "medio");

/* ---------------- 4. mais de 5 dias → BAIXO ---------------- */

const longe = calcularRiscoRotacao(ligaEspanhola, [
  { data: em(7), competicao: "UEFA Champions League", fase: "Round of 16" },
]);
assert.strictEqual(longe.nivel, "baixo", "7 dias é descanso: o motor não mexe no λ");
assert.strictEqual(longe.fator, 1);

/* ---------------- 5. o jogo atual já é a decisão ---------------- */

const atualDecisivo = calcularRiscoRotacao(
  { data: em(0), competicao: "UEFA Champions League", fase: "Round of 16" },
  [{ data: em(3), competicao: "UEFA Champions League", fase: "Quarter-finals" }],
);
assert.strictEqual(atualDecisivo.nivel, "baixo", "quem joga mata-mata agora não poupa ninguém");
assert.strictEqual(atualDecisivo.fator, 1);

/* ---------------- 6. entradas inválidas não lançam ---------------- */

assert.strictEqual(calcularRiscoRotacao(null, [ligaEspanhola]).nivel, "baixo");
assert.strictEqual(calcularRiscoRotacao(ligaEspanhola, null).nivel, "baixo");
assert.strictEqual(calcularRiscoRotacao({ data: "não é data", competicao: "UEFA Champions League" }, [ligaEspanhola]).nivel, "baixo");
assert.strictEqual(calcularRiscoRotacao(ligaEspanhola, [{ data: "lixo", competicao: "UEFA Champions League" }]).nivel, "baixo");
assert.strictEqual(semRisco().fator, 1);
assert.deepStrictEqual(mercadosDoRisco("baixo"), []);

/* ---------------- 7. ajuste dos dois lados ---------------- */

const aj = ajusteDeRotacao(alto, medio);
assert.strictEqual(aj.fatorCasa, FATOR_ALTO);
assert.strictEqual(aj.fatorFora, FATOR_MEDIO);
assert.ok(aj.aviso && /rotação/i.test(aj.aviso));

const ajSemNada = ajusteDeRotacao(semRisco(), null);
assert.strictEqual(ajSemNada.fatorCasa, 1);
assert.strictEqual(ajSemNada.fatorFora, 1);
assert.strictEqual(ajSemNada.aviso, null, "sem alerta, sem aviso");

/* ---------------- 8. o motor aplica o fator no λ ---------------- */

const jogo = (gf, ga, home) => ({
  id: String(Math.random()),
  date: em(-1),
  league: "esp.1",
  home,
  gf,
  ga,
  res: gf > ga ? "V" : gf === ga ? "E" : "D",
  xgEst: gf,
  oppXgEst: ga,
  xgF: null,
  xgA: null,
  corners: 5,
  oppCorners: 5,
  yellow: 1,
  red: 0,
  oppYellow: 1,
  fouls: 12,
  oppFouls: 12,
});
const casa = [3, 2, 2, 1, 2, 3, 1, 2, 2, 1].map((g) => jogo(g, 1, true));
const fora = [1, 1, 0, 1, 2, 0, 1, 1, 0, 2].map((g) => jogo(g, 1, false));

const semRotacao = runModel("Casa", "Fora", casa, fora, 2.65);
assert.strictEqual(semRotacao.rotacao, null, "sem risco o resultado não carrega ajuste");

const comRotacao = runModel(
  "Casa", "Fora", casa, fora, 2.65, undefined, null, undefined,
  ajusteDeRotacao(alto, semRisco()),
);
assert.ok(comRotacao.rotacao, "com risco o ajuste aparece no resultado");
assert.strictEqual(comRotacao.rotacao.fatorCasa, FATOR_ALTO);
assert.strictEqual(comRotacao.rotacao.fatorFora, 1);
assert.ok(
  comRotacao.lambdaHome < semRotacao.lambdaHome,
  `λ do mandante deve cair (sem ${semRotacao.lambdaHome} · com ${comRotacao.lambdaHome})`,
);
assert.strictEqual(comRotacao.lambdaAway, semRotacao.lambdaAway, "o lado sem rotação não se mexe");
assert.ok(comRotacao.probs.home <= semRotacao.probs.home + 1e-9, "P(casa) não pode subir com ataque reduzido");
assert.ok(comRotacao.probs.under25 >= semRotacao.probs.under25, "Under 2.5 tende a subir com ataque reduzido");
assert.ok(
  comRotacao.factors.some((f) => /rotação/i.test(f)),
  "o fator de rotação entra na lista que a tela abre",
);

/* O fator aplicado é exatamente o do módulo: λ novo ≈ λ antigo × 0,82. */
const esperado = Math.max(0.1, Math.min(4.5, semRotacao.lambdaHome * FATOR_ALTO));
assert.ok(
  Math.abs(comRotacao.lambdaHome - +esperado.toFixed(2)) <= 0.02,
  `λ deve cair ~18%: ${semRotacao.lambdaHome} → ${comRotacao.lambdaHome} (esperado ${esperado.toFixed(2)})`,
);

console.log("riscoRotacao: ok");
