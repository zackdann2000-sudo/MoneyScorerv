/**
 * Testes do estado do jogo — o rótulo "preview / ao vivo / final" da Pré-Live.
 *
 * Roda via `./scripts/unit-tests.sh estadoJogo`.
 *
 * O que estes testes protegem (bug real, visto em tela):
 *   1. `live_state` terminado NUNCA volta como "pre" — é isso que fazia um jogo
 *      encerrado anunciar "preview · 04/12/2026" no card "Fatores de xG";
 *   2. cache parado em "NS" com horário já passado não continua "pre";
 *   3. jogo adiado/cancelado não vira palpite de preview (null, não "pre");
 *   4. jogo futuro é "pre".
 */
const assert = require("node:assert");
const E = require("./estadoJogo.js");

const AGORA = Date.parse("2026-12-05T18:00:00Z");
const H = 3600000;

/* ---------------- 1. estados terminais do fornecedor ---------------- */
for (const s of ["FT", "AET", "FT_PEN", "PEN", "AWARDED", "ft"]) {
  assert.strictEqual(E.estadoDoJogo(s, "2026-12-04T22:00:00Z", AGORA), "encerrado", `estado ${s}`);
}

/* ---------------- 2. estados ao vivo ---------------- */
for (const s of ["INPLAY_1ST_HALF", "INPLAY_2ND_HALF", "HT", "BREAK", "INPLAY_PENALTIES"]) {
  assert.strictEqual(E.estadoDoJogo(s, "2026-12-05T17:00:00Z", AGORA), "ao-vivo", `estado ${s}`);
}

/* ---------------- 3. cache parado em "NS": o relógio decide -------------- */
{
  /* Jogo de ontem que o sync deixou em NS: 20h atrás ⇒ encerrado. */
  assert.strictEqual(E.estadoDoJogo("NS", "2026-12-04T22:00:00Z", AGORA), "encerrado");
  /* Começou 1h atrás e continua NS ⇒ em andamento, não preview. */
  assert.strictEqual(E.estadoDoJogo("NS", "2026-12-05T17:00:00Z", AGORA), "ao-vivo");
  /* Começa daqui a 2h ⇒ preview. */
  assert.strictEqual(E.estadoDoJogo("NS", "2026-12-05T20:00:00Z", AGORA), "pre");
  /* Exatamente no apito inicial ⇒ ao vivo. */
  assert.strictEqual(E.estadoDoJogo("NS", new Date(AGORA).toISOString(), AGORA), "ao-vivo");
  /* 3h e 1 minuto depois ⇒ encerrado (janela cobre prorrogação/pênaltis). */
  assert.strictEqual(E.estadoDoJogo("NS", new Date(AGORA - 3 * H - 60000).toISOString(), AGORA), "encerrado");
}

/* ---------------- 4. adiado/cancelado não é preview nem final ----------- */
for (const s of ["POSTPONED", "CANCELLED", "SUSPENDED", "ABANDONED", "TBD"]) {
  assert.strictEqual(E.estadoDoJogo(s, "2026-12-04T22:00:00Z", AGORA), null, `estado ${s}`);
}

/* ---------------- 5. sem informação ⇒ null (a UI cai no tipo gravado) ---- */
{
  assert.strictEqual(E.estadoDoJogo(null, null, AGORA), null);
  assert.strictEqual(E.estadoDoJogo("", "data-invalida", AGORA), null);
}

console.log("✅ estadoJogo ok — jogo encerrado nunca volta como preview");
