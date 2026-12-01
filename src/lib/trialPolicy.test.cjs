const assert = require("assert");
const {
  decidirAcesso,
  motivoBloqueio,
  horasDeTrial,
  TRIAL_HORAS,
  TRIAL_HORAS_MAX,
  MAX_CONTAS_POR_IP,
  EXPIRA_VITALICIO,
} = require("./trialPolicy.js");

// Dono: sempre owner/vip vitalício, mesmo com device/IP já usados.
const owner = decidirAcesso({ isOwner: true, reusado: true, contasNoIp: 99 });
assert.strictEqual(owner.role, "owner");
assert.strictEqual(owner.plan, "vip");
assert.strictEqual(owner.expiresAt.getTime(), EXPIRA_VITALICIO.getTime());
assert.strictEqual(motivoBloqueio({ isOwner: true, reusado: true, contasNoIp: 99 }), null);

// device_id repetido = bloqueio imediato (primário).
const reusado = decidirAcesso({ isOwner: false, reusado: true, contasNoIp: 0 });
assert.strictEqual(reusado.role, "user");
assert.strictEqual(reusado.plan, "free");
assert.strictEqual(reusado.expiresAt, null);
assert.strictEqual(motivoBloqueio({ isOwner: false, reusado: true }), "device");

// IP binário: 1 trial por IP. A primeira conta do IP ganha, a segunda não.
const agora = new Date("2025-01-01T00:00:00.000Z");
{
  const novo = decidirAcesso({ isOwner: false, reusado: false, contasNoIp: 0, agora });
  assert.strictEqual(novo.plan, "vip", "1ª conta no IP deve ser vip");
  assert.strictEqual(novo.expiresAt.toISOString(), "2025-01-02T00:00:00.000Z", "trial de 1 dia exato");
  assert.strictEqual(motivoBloqueio({ isOwner: false, reusado: false, contasNoIp: 0 }), null);
}

// Qualquer conta a partir da segunda no mesmo IP → free (sem bloquear o cadastro).
for (const contasNoIp of [1, 2, 3]) {
  const bloq = decidirAcesso({ isOwner: false, reusado: false, contasNoIp, agora });
  assert.strictEqual(bloq.plan, "free", `${contasNoIp} conta(s) no IP → free`);
  assert.strictEqual(bloq.expiresAt, null);
  assert.strictEqual(bloq.role, "user", "conta é criada como user, não recusada");
  assert.strictEqual(motivoBloqueio({ isOwner: false, reusado: false, contasNoIp }), "ip");
}

// device vence o IP como motivo (o primário explica o bloqueio).
assert.strictEqual(motivoBloqueio({ isOwner: false, reusado: true, contasNoIp: 5 }), "device");

assert.strictEqual(TRIAL_HORAS, 24);
assert.strictEqual(MAX_CONTAS_POR_IP, 1);

/* ---------------- growth hack ?trial=72 ---------------- */

assert.strictEqual(horasDeTrial(undefined), 24); // sem intenção = 24h
assert.strictEqual(horasDeTrial(72), 72);
assert.strictEqual(horasDeTrial(0), 24); // inválido cai no padrão
assert.strictEqual(horasDeTrial(-5), 24);
assert.strictEqual(horasDeTrial(NaN), 24);
assert.strictEqual(horasDeTrial(TRIAL_HORAS_MAX + 999), TRIAL_HORAS_MAX); // teto de 30 dias

{
  const com72 = decidirAcesso({ isOwner: false, reusado: false, contasNoIp: 0, trialHoras: 72, agora });
  assert.strictEqual(com72.plan, "vip");
  assert.strictEqual(com72.expiresAt.toISOString(), "2025-01-04T00:00:00.000Z", "72h = 3 dias exatos");
}
{
  // intenção inválida não estica o trial
  const invalida = decidirAcesso({ isOwner: false, reusado: false, contasNoIp: 0, trialHoras: NaN, agora });
  assert.strictEqual(invalida.expiresAt.toISOString(), "2025-01-02T00:00:00.000Z");
}
{
  // teto: nunca além de TRIAL_HORAS_MAX
  const teto = decidirAcesso({ isOwner: false, reusado: false, contasNoIp: 0, trialHoras: 999999, agora });
  const esperado = new Date(agora.getTime() + TRIAL_HORAS_MAX * 3600 * 1000).toISOString();
  assert.strictEqual(teto.expiresAt.toISOString(), esperado);
}

console.log("trialPolicy ok");