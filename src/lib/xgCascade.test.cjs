const assert = require("assert");
const {
  rodarCascataXg,
  xgValido,
  montarCascataTime,
  ligaUnderstatPara,
  cacheVencido,
  temporadaUnderstat,
  UNDERSTAT_TTL_MS,
  validarXg,
  comValidacao,
  seloXg,
  LIMIAR_DIVERGENCIA_XG,
} = require("./xgCascade.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

const valor = (fonte, xgFor = 1.5, xgAgainst = 1.0, sample = 10) => ({
  xgFor,
  xgAgainst,
  sample,
  fonte,
  estimado: fonte === "espn",
});

/* ---------------- 1. validade do número ---------------- */
t("xG válido passa", () => {
  assert.strictEqual(xgValido(valor("understat")), true);
});

t("xG negativo é descartado", () => {
  assert.strictEqual(xgValido(valor("api-football", -0.1, 1)), false);
});

t("NaN é descartado", () => {
  assert.strictEqual(xgValido(valor("api-football", NaN, 1)), false);
});

t("amostra vazia é descartada (média de zero jogo não existe)", () => {
  assert.strictEqual(xgValido(valor("espn", 1.5, 1.0, 0)), false);
});

t("null e undefined são descartados", () => {
  assert.strictEqual(xgValido(null), false);
  assert.strictEqual(xgValido(undefined), false);
});

/* ---------------- 2. ordem da cascata ---------------- */
const fornecedores = (chamadas, comportamentos) =>
  comportamentos.map((c, i) => ({
    nome: ["understat", "api-football", "sportmonks", "espn"][i],
    rotulo: ["Understat", "API-Football", "SportMonks", "ESPN (estimado por chutes)"][i],
    disponivel: () => c.disponivel !== false,
    buscar: async () => {
      chamadas.push(["understat", "api-football", "sportmonks", "espn"][i]);
      if (c.erro) throw new Error(c.erro);
      return c.valor ?? null;
    },
  }));

async function cascata() {
  /* Understat responde: ninguém depois é chamado */
  {
    const chamadas = [];
    const r = await rodarCascataXg(
      fornecedores(chamadas, [
        { valor: valor("understat") },
        { valor: valor("api-football") },
        { valor: null },
        { valor: valor("espn") },
      ])
    );
    assert.deepStrictEqual(chamadas, ["understat"], "para no primeiro que responde");
    assert.strictEqual(r.data.fonte, "understat");
    assert.strictEqual(r.source, "Understat");
    assert.strictEqual(r.attempts.length, 1);
    ok++;
    console.log("✅ para no primeiro fornecedor que responde e não chama os outros");
  }

  /* Understat cai -> API-Football responde */
  {
    const chamadas = [];
    const r = await rodarCascataXg(
      fornecedores(chamadas, [
        { erro: "site fora do ar" },
        { valor: valor("api-football") },
        { valor: null },
        { valor: valor("espn") },
      ])
    );
    assert.deepStrictEqual(chamadas, ["understat", "api-football"]);
    assert.strictEqual(r.data.fonte, "api-football");
    assert.strictEqual(r.attempts[0].ok, false);
    assert.match(r.attempts[0].reason, /fora do ar/);
    ok++;
    console.log("✅ erro no Understat não derruba a cascata; a API-Football assume");
  }

  /* Understat e API-Football caem -> SportMonks */
  {
    const chamadas = [];
    const r = await rodarCascataXg(
      fornecedores(chamadas, [
        { valor: null },
        { valor: null },
        { valor: valor("sportmonks") },
        { valor: valor("espn") },
      ])
    );
    assert.deepStrictEqual(chamadas, ["understat", "api-football", "sportmonks"]);
    assert.strictEqual(r.data.fonte, "sportmonks");
    ok++;
    console.log("✅ dois fornecedores vazios -> SportMonks assume");
  }

  /* tudo cai -> ESPN estimado, e a flag diz que é estimado */
  {
    const r = await rodarCascataXg(
      fornecedores([], [
        { erro: "e1" },
        { valor: null },
        { valor: null },
        { valor: valor("espn") },
      ])
    );
    assert.strictEqual(r.data.fonte, "espn");
    assert.strictEqual(r.data.estimado, true, "ESPN é estimado por chutes");
    assert.strictEqual(r.source, "ESPN (estimado por chutes)");
    ok++;
    console.log("✅ último recurso é a ESPN, marcado como ESTIMADO");
  }

  /* ninguém responde -> null, sem inventar número */
  {
    const r = await rodarCascataXg(
      fornecedores([], [{ valor: null }, { valor: null }, { valor: null }, { valor: null }])
    );
    assert.strictEqual(r.data, null);
    assert.strictEqual(r.source, "indisponível");
    assert.strictEqual(r.attempts.length, 4, "as 4 tentativas ficam registradas");
    ok++;
    console.log("✅ todos falham -> null + motivo de cada fornecedor (nada inventado)");
  }

  /* valor inválido no primeiro não contamina: cai para o próximo */
  {
    const chamadas = [];
    const r = await rodarCascataXg(
      fornecedores(chamadas, [
        { valor: valor("understat", NaN, 1) },
        { valor: valor("api-football") },
        { valor: null },
        { valor: valor("espn") },
      ])
    );
    assert.strictEqual(r.data.fonte, "api-football");
    assert.match(r.attempts[0].reason, /inválido/);
    ok++;
    console.log("✅ valor inválido é rejeitado e a cascata segue (não propaga NaN)");
  }

  /* fornecedor indisponível não é chamado, mas fica registrado */
  {
    const chamadas = [];
    const r = await rodarCascataXg(
      fornecedores(chamadas, [
        { disponivel: false, valor: valor("understat") },
        { valor: valor("api-football") },
        { valor: null },
        { valor: valor("espn") },
      ])
    );
    assert.deepStrictEqual(chamadas, ["api-football"], "indisponível nem é chamado");
    assert.strictEqual(r.attempts[0].ok, false);
    assert.match(r.attempts[0].reason, /indisponível/);
    ok++;
    console.log("✅ fornecedor indisponível não gasta chamada, mas aparece no relatório");
  }

  /* disponivel() que lança não derruba tudo */
  {
    const lista = [
      { nome: "x", rotulo: "X", disponivel: () => { throw new Error("boom"); }, buscar: async () => valor("understat") },
      { nome: "y", rotulo: "Y", disponivel: () => true, buscar: async () => valor("api-football") },
    ];
    const r = await rodarCascataXg(lista);
    assert.strictEqual(r.data.fonte, "api-football");
    ok++;
    console.log("✅ disponivel() que lança é tratado como falha, não como exceção fatal");
  }

  /* montarCascataTime: liga fora do top-6 é pulada de verdade */
  {
    const chamadas = [];
    const marca = (nome) => async () => {
      chamadas.push(nome);
      return nome === "apiFootball" ? valor("api-football") : null;
    };
    const lista = montarCascataTime({
      ligaUnderstat: null,
      understat: marca("understat"),
      apiFootball: marca("apiFootball"),
      sportmonks: marca("sportmonks"),
      espn: marca("espn"),
    });
    const r = await rodarCascataXg(lista);
    assert.deepStrictEqual(chamadas, ["apiFootball"], "Understat não é consultado");
    assert.strictEqual(r.data.fonte, "api-football");
    ok++;
    console.log("✅ liga fora do top-6 não consulta o Understat (economiza latência)");
  }

  /* montarCascataTime: liga do top-6 consulta primeiro */
  {
    const chamadas = [];
    const marca = (nome, v) => async () => {
      chamadas.push(nome);
      return v;
    };
    const lista = montarCascataTime({
      ligaUnderstat: "EPL",
      understat: marca("understat", valor("understat")),
      apiFootball: marca("apiFootball", valor("api-football")),
      sportmonks: marca("sportmonks", null),
      espn: marca("espn", valor("espn")),
    });
    const r = await rodarCascataXg(lista);
    assert.deepStrictEqual(chamadas, ["understat"]);
    assert.strictEqual(r.data.fonte, "understat");
    ok++;
    console.log("✅ liga do top-6 consulta o Understat PRIMEIRO");
  }

  console.log(`\n✅ xgCascade: ${ok} asserção(ões) verde(s)`);
}

/* ---------------- 3. mapeamento de liga ---------------- */
t("mapeia os nomes de liga do projeto para os slugs do Understat", () => {
  assert.strictEqual(ligaUnderstatPara("Premier League"), "EPL");
  assert.strictEqual(ligaUnderstatPara("EPL"), "EPL");
  assert.strictEqual(ligaUnderstatPara("eng.1"), "EPL");
  assert.strictEqual(ligaUnderstatPara("La Liga"), "La_liga");
  assert.strictEqual(ligaUnderstatPara("LaLiga"), "La_liga");
  assert.strictEqual(ligaUnderstatPara("Bundesliga"), "Bundesliga");
  assert.strictEqual(ligaUnderstatPara("Serie A"), "Serie_A");
  assert.strictEqual(ligaUnderstatPara("Ligue 1"), "Ligue_1");
});

t("campeonato de outro país que se chama Série A NÃO vira Serie A italiana", () => {
  /* o bug real: "brasileiraoseriea" casa com /seriea/ e daria xG da Itália */
  assert.strictEqual(ligaUnderstatPara("Brasileirão Série A"), null);
  assert.strictEqual(ligaUnderstatPara("Brasileirao Serie A"), null);
  assert.strictEqual(ligaUnderstatPara("Serie A Argentina"), null);
});

t("liga fora do top-6 devolve null", () => {
  assert.strictEqual(ligaUnderstatPara("Championship"), null);
  assert.strictEqual(ligaUnderstatPara("Eredivisie"), null);
  assert.strictEqual(ligaUnderstatPara("MLS"), null);
  assert.strictEqual(ligaUnderstatPara(""), null);
  assert.strictEqual(ligaUnderstatPara(null), null);
});

t("Serie A italiana continua sendo reconhecida", () => {
  assert.strictEqual(ligaUnderstatPara("Serie A"), "Serie_A");
  assert.strictEqual(ligaUnderstatPara("ita.1"), "Serie_A");
});

/* ---------------- 4. TTL ---------------- */
t("cache com 11h59 ainda vale; com 12h01 venceu", () => {
  const agora = Date.UTC(2026, 0, 15, 12, 0, 0);
  assert.strictEqual(cacheVencido(new Date(agora - 11 * 3600_000), agora), false);
  assert.strictEqual(cacheVencido(new Date(agora - UNDERSTAT_TTL_MS - 60_000), agora), true);
});

t("cache sem data é vencido (nunca confiar em linha sem timestamp)", () => {
  assert.strictEqual(cacheVencido(null), true);
  assert.strictEqual(cacheVencido(undefined), true);
  assert.strictEqual(cacheVencido("data-invalida"), true);
});

/* ---------------- 5. temporada ---------------- */
t("temporada europeia vira em julho", () => {
  assert.strictEqual(temporadaUnderstat(new Date(Date.UTC(2026, 6, 1))), 2026); // julho
  assert.strictEqual(temporadaUnderstat(new Date(Date.UTC(2026, 5, 30))), 2025); // junho
  assert.strictEqual(temporadaUnderstat(new Date(Date.UTC(2026, 11, 10))), 2026); // dezembro
});

/* ---------------- 6. conferência do xG (Football Charts) ---------------- */
t("as duas fontes concordando não marca baixa confiança", () => {
  const r = validarXg(
    { xgFor: 1.6, xgAgainst: 1.1, estimado: false, fonte: "understat" },
    { fonte: "football-charts", xgFor: 1.7, xgAgainst: 1.05 },
  );
  assert.strictEqual(r.baixaConfianca, false);
  assert.strictEqual(r.motivo, null);
  assert.ok(r.divergenciaPct <= LIMIAR_DIVERGENCIA_XG);
});

t("divergência acima de 15% marca baixa confiança", () => {
  const r = validarXg(
    { xgFor: 2.0, xgAgainst: 1.0, estimado: false, fonte: "understat" },
    { fonte: "football-charts", xgFor: 1.6, xgAgainst: 1.0 }, // 20% no ataque
  );
  assert.strictEqual(r.baixaConfianca, true);
  assert.ok(/divergem/.test(r.motivo));
});

t("a divergência que conta é a MAIOR das duas (defesa bate, ataque não)", () => {
  const r = validarXg(
    { xgFor: 1.0, xgAgainst: 1.0, estimado: false, fonte: "understat" },
    { fonte: "football-charts", xgFor: 1.0, xgAgainst: 1.3 },
  );
  assert.strictEqual(r.baixaConfianca, true);
});

t("exatamente no limiar de 15% não marca (o limiar é estrito)", () => {
  const r = validarXg(
    { xgFor: 2.0, xgAgainst: 1.0, estimado: false, fonte: "understat" },
    { fonte: "football-charts", xgFor: 1.7, xgAgainst: 1.0 },
  );
  assert.strictEqual(r.divergenciaPct, 0.15);
  assert.strictEqual(r.baixaConfianca, false);
});

t("sem segunda fonte não é desconfiança: é ausência", () => {
  const r = validarXg({ xgFor: 1.5, xgAgainst: 1.2, estimado: false, fonte: "understat" }, null);
  assert.strictEqual(r.baixaConfianca, false);
  assert.strictEqual(r.divergenciaPct, null);
});

t("xG estimado por chutes nunca é conferido", () => {
  const r = validarXg(
    { xgFor: 1.0, xgAgainst: 1.0, estimado: true, fonte: "espn" },
    { fonte: "football-charts", xgFor: 3.0, xgAgainst: 0.2 },
  );
  assert.strictEqual(r.baixaConfianca, false);
  assert.strictEqual(r.divergenciaPct, null);
});

t("número inválido na conferência é ignorado, não vira NaN na tela", () => {
  const r = validarXg(
    { xgFor: 1.5, xgAgainst: 1.0, estimado: false, fonte: "understat" },
    { fonte: "football-charts", xgFor: NaN, xgAgainst: 1.0 },
  );
  assert.strictEqual(r.divergenciaPct, null);
  assert.strictEqual(r.baixaConfianca, false);
});

t("base zero com conferência acima de zero é divergência máxima", () => {
  const r = validarXg(
    { xgFor: 0, xgAgainst: 0, estimado: false, fonte: "understat" },
    { fonte: "football-charts", xgFor: 1.2, xgAgainst: 0 },
  );
  assert.strictEqual(r.baixaConfianca, true);
});

t("comValidacao anexa sem trocar o número nem mutar o original", () => {
  const base = { xgFor: 2.0, xgAgainst: 1.0, sample: 10, fonte: "understat", estimado: false };
  const v = comValidacao(base, { fonte: "football-charts", xgFor: 1.0, xgAgainst: 1.0 });
  assert.strictEqual(v.xgFor, 2.0); // o valor da cascata é preservado
  assert.strictEqual(v.validacao.baixaConfianca, true);
  assert.strictEqual(base.validacao, undefined); // não mutou
});

t("sem conferência, comValidacao devolve o mesmo objeto", () => {
  const base = { xgFor: 1.5, xgAgainst: 1.0, sample: 10, fonte: "understat", estimado: false };
  assert.strictEqual(comValidacao(base, null), base);
});

t("selo da UI: oficial vira 'baixa confiança' quando a conferência discorda", () => {
  assert.strictEqual(seloXg({ fonte: "understat" }), "Oficial");
  assert.strictEqual(seloXg({ fonte: "espn" }), "Est.");
  assert.strictEqual(
    seloXg({ fonte: "understat", validacao: { baixaConfianca: true, divergenciaPct: 0.2, motivo: "x" } }),
    "Oficial · baixa confiança",
  );
});

cascata().catch((e) => {
  console.error("❌ xgCascade:", e.message);
  process.exit(1);
});