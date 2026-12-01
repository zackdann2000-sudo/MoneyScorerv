const assert = require("assert");
const {
  parseTrialHoras,
  saveTrialIntent,
  getTrialHoras,
  clearTrialIntent,
  captureTrialIntent,
  TRIAL_INTENT_KEY,
  TRIAL_HORAS_MAX,
} = require("./trialIntent.js");

/* ---------------- parseTrialHoras ---------------- */

assert.strictEqual(parseTrialHoras("72"), 72);
assert.strictEqual(parseTrialHoras(72), 72);
assert.strictEqual(parseTrialHoras("72.4"), 72); // arredonda
assert.strictEqual(parseTrialHoras("0"), null);
assert.strictEqual(parseTrialHoras("-3"), null);
assert.strictEqual(parseTrialHoras("abc"), null);
assert.strictEqual(parseTrialHoras(""), null);
assert.strictEqual(parseTrialHoras(null), null);
assert.strictEqual(parseTrialHoras(undefined), null);
assert.strictEqual(parseTrialHoras(TRIAL_HORAS_MAX + 1), null); // acima do teto
assert.strictEqual(parseTrialHoras(TRIAL_HORAS_MAX), TRIAL_HORAS_MAX);

/* ---------------- storage (mock) ---------------- */

const mem = new Map();
global.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};

assert.strictEqual(getTrialHoras(), null);

// capture pela query string (?trial=72) → grava e devolve
assert.strictEqual(captureTrialIntent("?trial=72"), 72);
assert.strictEqual(getTrialHoras(), 72);
assert.ok(mem.get(TRIAL_INTENT_KEY), "deve gravar na chave gs_trial_intent");

// capture sem parâmetro → cai para a intenção já salva
assert.strictEqual(captureTrialIntent(""), 72);

// save ignora valor inválido
clearTrialIntent();
assert.strictEqual(getTrialHoras(), null);
saveTrialIntent(0);
assert.strictEqual(getTrialHoras(), null, "0h é inválido, não deve gravar");

// save válido
saveTrialIntent(48);
assert.strictEqual(getTrialHoras(), 48);

// JSON corrompido no storage não quebra
global.localStorage.setItem(TRIAL_INTENT_KEY, "not-json");
assert.strictEqual(getTrialHoras(), null);

// clear
saveTrialIntent(72);
clearTrialIntent();
assert.strictEqual(getTrialHoras(), null);

/* ---------------- ambiente sem storage ---------------- */

delete global.localStorage;
assert.strictEqual(getTrialHoras(), null);
assert.doesNotThrow(() => saveTrialIntent(72));
assert.doesNotThrow(() => clearTrialIntent());
assert.strictEqual(captureTrialIntent("?trial=72"), 72); // sem storage ainda devolve o valor da URL (só não persiste)

console.log("trialIntent ok");
