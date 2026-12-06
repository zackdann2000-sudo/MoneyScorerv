/* Suíte: src/lib/hub/smStats.ts — estatísticas de time do Sportmonks por NOME
 *
 * Contexto do débito: este módulo resolvia as métricas por `type_id` numérico
 * (78 desarmes, 60 throw-ins). Um probe na API real (`/fixtures/date/{dia}
 * ?include=statistics.type`) mostrou que os ids em circulação NÃO conferem —
 * no payload de hoje `52` é *Goals* e `84` é *Yellowcards*. Id chutado troca
 * uma estatística por outra sem avisar, então a chave passou a ser o NOME
 * (`type.name` / `developer_name` / `code`).
 *
 * As linhas abaixo são recortadas do payload real (fixture 19722066,
 * Newcastle x Sunderland) mais os tipos avançados que o plano completo
 * publicaria.
 *
 * O que esta suíte protege:
 *  1. resolução por nome, ignorando `type_id` (mesmo id errado não mente);
 *  2. nome ausente/estatística fora do payload = `null`, nunca 0;
 *  3. desarmes vêm da MESMA implementação do Raio-X (`statsAvancadas.ts`);
 *  4. lado resolvido por `location` e, sem ele, pelo id do time.
 */
const assert = require("node:assert");
const { statsTimeSm, valorStatTimeSm } = require("./smStats.js");

let ok = 0;
const teste = (nome, fn) => {
  try {
    fn();
    ok++;
    console.log(`✅ ${nome}`);
  } catch (e) {
    console.error(`❌ ${nome}\n   ${e.message}`);
    process.exitCode = 1;
  }
};

const linha = (nome, location, value, extra = {}) =>
  Object.assign({ location, data: { value }, type: { name: nome, code: nome.toUpperCase().replace(/[^A-Z0-9]/g, "_") } }, extra);

teste("throw-ins: resolve pelo type.name (e não por type_id)", () => {
  const rows = [
    /* type_id 1 é lixo de propósito: se o código voltar a olhar id, quebra. */
    linha("Throw-ins", "home", 24, { type_id: 1 }),
    linha("Throw-ins", "away", 18, { type_id: 1 }),
  ];
  const r = statsTimeSm(rows, { casaId: 20, foraId: 3 });
  assert.strictEqual(r.throwIns, 24);
  assert.strictEqual(r.oppThrowIns, 18);
});

teste("throw-ins: aceita variações de nome (Throwins / Throw Ins / code)", () => {
  assert.strictEqual(statsTimeSm([linha("Throwins", "home", 21)], { casaId: 1, foraId: 2 }).throwIns, 21);
  assert.strictEqual(statsTimeSm([linha("Throw Ins", "home", 22)], { casaId: 1, foraId: 2 }).throwIns, 22);
  const soCode = [{ location: "home", data: { value: 25 }, type: { code: "THROW_INS" } }];
  assert.strictEqual(statsTimeSm(soCode, { casaId: 1, foraId: 2 }).throwIns, 25);
});

teste("desarmes: vêm da implementação única do Raio-X avançado", () => {
  const rows = [linha("Tackles", "home", 19), linha("Tackles", "away", 7)];
  const r = statsTimeSm(rows, { casaId: 20, foraId: 3 });
  assert.strictEqual(r.tackles, 19);
  assert.strictEqual(r.oppTackles, 7);
});

teste("payload real (sem esses tipos) devolve null, nunca 0", () => {
  const real = [
    { type_id: 34, participant_id: 20, location: "home", data: { value: 16 }, type: { name: "Corners" } },
    { type_id: 45, participant_id: 20, location: "home", data: { value: 69 }, type: { name: "Ball Possession %" } },
    { type_id: 52, participant_id: 20, location: "home", data: { value: 0 }, type: { name: "Goals" } },
    { type_id: 84, participant_id: 20, location: "home", data: { value: 2 }, type: { name: "Yellowcards" } },
  ];
  assert.deepStrictEqual(statsTimeSm(real, { casaId: 20, foraId: 3 }), {
    tackles: null,
    oppTackles: null,
    throwIns: null,
    oppThrowIns: null,
  });
});

teste("sem `location`, o lado vem do participant_id; linha órfã é ignorada", () => {
  const rows = [
    { participant_id: 20, data: { value: 30 }, type: { name: "Throw-ins" } },
    { participant_id: 3, data: { value: 12 }, type: { name: "Throw-ins" } },
    { participant_id: 999, data: { value: 99 }, type: { name: "Throw-ins" } },
  ];
  const r = statsTimeSm(rows, { casaId: 20, foraId: 3 });
  assert.strictEqual(r.throwIns, 30);
  assert.strictEqual(r.oppThrowIns, 12);
});

teste("valor em string com vírgula é aceito; vazio é null", () => {
  const rows = [
    { location: "home", value: "1,5", type: { name: "Throw-ins" } },
    { location: "away", value: "", type: { name: "Throw-ins" } },
  ];
  const r = statsTimeSm(rows, { casaId: 1, foraId: 2 });
  assert.strictEqual(r.throwIns, 1.5);
  assert.strictEqual(r.oppThrowIns, null);
});

teste("valorStatTimeSm expõe a leitura por lado (usada pelos campos opcionais)", () => {
  const rows = [linha("Throw-ins", "home", 8), linha("Throw-ins", "away", 9)];
  assert.strictEqual(valorStatTimeSm(rows, "throwIns", "home", { casaId: 1, foraId: 2 }), 8);
  assert.strictEqual(valorStatTimeSm(rows, "throwIns", "away", { casaId: 1, foraId: 2 }), 9);
  assert.strictEqual(valorStatTimeSm(null, "throwIns", "home", {}), null);
});

console.log(`\n${ok} teste(s) verde(s)`);
