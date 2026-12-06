/**
 * Testes do Raio-X Tático multi-API — dados SINTÉTICOS, nenhuma rede.
 *
 * Roda via `./scripts/unit-tests.sh perfilConfronto`, que transpila src/lib com
 * esbuild e executa este arquivo contra o JS gerado.
 *
 * O que estes testes protegem (é o requisito de produto mais fácil de perder
 * numa refatoração):
 *   1. média só dos jogos QUE TÊM o dado (jogo sem o campo não vira 0);
 *   2. cascata: ESPN primeiro, próxima fonte quando a amostra da ESPN é curta;
 *   3. regra de ouro: nenhuma fonte com o dado ⇒ `null` ⇒ "Indisponível";
 *   4. a leitura do lado é do TIME, não do adversário (mando invertido).
 */
const assert = require("node:assert");
const P = require("./perfilConfronto.js");

/** Jogo sintético com os campos que o app usa; `over` sobrescreve. */
function jogo(i, over = {}) {
  return Object.assign(
    {
      id: `j${i}`,
      date: `2026-01-${String(i + 1).padStart(2, "0")}`,
      league: "bra.1",
      home: true,
      opp: { id: "op", name: "Adversário", short: "ADV", logo: "" },
      gf: 1,
      ga: 1,
      res: "E",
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
      oppCorners: null,
      oppSot: null,
      oppFouls: null,
      oppYellow: null,
      oppRed: null,
      oppOffsides: null,
      /* Mercados novos: undefined = "campo não existe no payload" (linha antiga
         do cache), igual ao que o HistGame real entrega quando falta o dado. */
      passes: null,
      oppPasses: null,
      throwIns: null,
      oppThrowIns: null,
      goalKicks: null,
      oppGoalKicks: null,
      /* Campos do Raio-X avançado — mesma regra: `undefined`/null = sem dado. */
      blockedShots: null,
      accuratePasses: null,
      passPct: null,
      longBalls: null,
      crosses: null,
      interceptions: null,
      clearances: null,
      shotsInsideBox: null,
      shotsOutsideBox: null,
      xgOtF: null,
      xgOtA: null,
      bigChances: null,
      hitWoodwork: null,
      finalThirdPasses: null,
      duelsWon: null,
      errorsToShot: null,
      goalsPrevented: null,
      xgF: null,
      xgA: null,
    },
    over,
  );
}

/* ---------------- 1. média só dos jogos que têm o campo ---------------- */
{
  const jogos = [
    jogo(0, { fouls: 10 }),
    jogo(1, { fouls: 12 }),
    jogo(2, { fouls: null }),
    jogo(3, { fouls: 14 }),
    jogo(4, { fouls: null }),
  ];
  const r = P.resolverMetrica([{ fonte: "espn", jogos }], "faltasCometidas");
  assert.strictEqual(r.media, 12); // (10+12+14)/3 — o null não entra como 0
  assert.strictEqual(r.amostra, 3);
  assert.strictEqual(r.fonte, "espn");
}

/* ---------------- 2. regra de ouro: sem dado ⇒ null (nunca 0) ---------- */
{
  const jogos = [jogo(0, { shots: null }), jogo(1), jogo(2)];
  assert.strictEqual(P.resolverMetrica([{ fonte: "espn", jogos }], "finalizacoes"), null);
  /* Amostra curta (2 jogos com dado) também não vira média. */
  const dois = [jogo(0, { saves: 3 }), jogo(1, { saves: 5 }), jogo(2, { saves: null })];
  assert.strictEqual(P.resolverMetrica([{ fonte: "espn", jogos: dois }], "defesas"), null);
}

/* ---------------- 3. cascata: ESPN sem o campo ⇒ desarmes vêm do Sportmonks ---------------- */
{
  const espn = [jogo(0, { fouls: 9 }), jogo(1, { fouls: 11 }), jogo(2, { fouls: 10 })];
  const sm = [
    jogo(0, { tackles: 18 }),
    jogo(1, { tackles: 22 }),
    jogo(2, { tackles: 20 }),
  ];
  const cons = [
    { fonte: "espn", jogos: espn },
    { fonte: "sportmonks", jogos: sm },
  ];
  const desarmes = P.resolverMetrica(cons, "desarmes");
  assert.strictEqual(desarmes.fonte, "sportmonks");
  assert.strictEqual(desarmes.media, 20);
  assert.strictEqual(desarmes.amostra, 3);

  /* ESPN entregou desarmes nos 3 jogos ⇒ a ESPN ganha (é a primária). */
  const espnComTackles = [jogo(0, { tackles: 10 }), jogo(1, { tackles: 12 }), jogo(2, { tackles: 14 })];
  const r = P.resolverMetrica([{ fonte: "espn", jogos: espnComTackles }, { fonte: "sportmonks", jogos: sm }], "desarmes");
  assert.strictEqual(r.fonte, "espn");
  assert.strictEqual(r.media, 12);
}

/* ---------------- 4. fonte que não publica a métrica é pulada ---------- */
{
  /* Football-Data não publica nada de jogo: mesmo com jogos cheios, não resolve. */
  const fd = [jogo(0, { shots: 10 }), jogo(1, { shots: 12 }), jogo(2, { shots: 14 })];
  assert.strictEqual(P.resolverMetrica([{ fonte: "footballdata", jogos: fd }], "finalizacoes"), null);
  /* API-Football não publica desarmes — nem se o campo vier preenchido por engano. */
  assert.strictEqual(P.resolverMetrica([{ fonte: "api-football", jogos: fd }], "desarmes"), null);
}

/* ---------------- 5. faltas SOFRIDAS = faltas do adversário ------------ */
{
  const jogos = [
    jogo(0, { fouls: 8, oppFouls: 15 }),
    jogo(1, { fouls: 14, oppFouls: 9 }),
    jogo(2, { fouls: 10, oppFouls: 12 }),
  ];
  const r = P.resolverMetrica([{ fonte: "espn", jogos }], "faltasSofridas");
  assert.strictEqual(r.media, 12); // (15+9+12)/3, não as faltas do próprio time
  assert.strictEqual(r.derivada, true);
  assert.strictEqual(r.fonte, "espn");
}

/* ---------------- 6. janela: só os últimos N jogos -------------------- */
{
  const jogos = [
    jogo(0, { shots: 20 }),
    jogo(1, { shots: 20 }),
    jogo(2, { shots: 20 }),
    jogo(3, { shots: 4 }), // fora da janela de 3
    jogo(4, { shots: 4 }),
  ];
  const r = P.resolverMetrica([{ fonte: "espn", jogos }], "finalizacoes", 3);
  assert.strictEqual(r.media, 20);
  assert.strictEqual(r.amostra, 3);
}

/* ---------------- 7. painel: grupos, indisponibilidade e procedência --- */
{
  const casa = [
    { fonte: "espn", jogos: [jogo(0, { shots: 12, sot: 5, corners: 6, fouls: 11 }), jogo(1, { shots: 10, sot: 3, corners: 4, fouls: 13 }), jogo(2, { shots: 14, sot: 7, corners: 8, fouls: 9 })] },
  ];
  const fora = [
    { fonte: "espn", jogos: [jogo(0, { shots: 8, sot: 2, corners: 3, fouls: 16 }), jogo(1, { shots: 6, sot: 1, corners: 2, fouls: 18 }), jogo(2, { shots: 10, sot: 4, corners: 5, fouls: 14 })] },
  ];
  const perfil = P.perfilDoConfronto({ casa, fora });

  assert.deepStrictEqual(perfil.grupos.map((g) => g.id), ["ataque", "posse", "defesa", "goleiro"]);
  const ataque = perfil.grupos[0];
  assert.strictEqual(ataque.indisponivel, false);
  const fin = ataque.metricas.find((m) => m.id === "finalizacoes");
  assert.strictEqual(fin.casa.media, 12);
  assert.strictEqual(fin.fora.media, 8);
  assert.strictEqual(fin.comparavel, true);
  /* `disponiveis` é o número que o acordeão mostra no título do grupo. */
  assert.strictEqual(ataque.disponiveis, ataque.metricas.filter((m) => m.comparavel).length);
  assert.ok(ataque.disponiveis >= 2);

  /* Defesa e disciplina: só faltas tem número dos dois lados; desarmes,
     interceptações e rebatidas continuam null (nunca zero). */
  const defesa = perfil.grupos.find((g) => g.id === "defesa");
  assert.strictEqual(defesa.indisponivel, false);
  assert.strictEqual(defesa.disponiveis, 1);
  const faltas = defesa.metricas.find((m) => m.id === "faltasCometidas");
  assert.strictEqual(faltas.casa.media, 11);
  assert.strictEqual(faltas.comparavel, true);
  for (const id of ["desarmes", "interceptacoes", "rebatidas"]) {
    const m = defesa.metricas.find((x) => x.id === id);
    assert.strictEqual(m.casa, null, `${id} não pode ter número`);
    assert.strictEqual(m.fora, null, `${id} não pode ter número`);
  }

  /* rodapé de procedência */
  assert.deepStrictEqual(perfil.fontes, ["espn"]);
  assert.strictEqual(perfil.amostra, 3);
}

/* ---------------- 8. um lado só: não é comparável (sem barra enganosa) - */
{
  const casa = [
    { fonte: "espn", jogos: [jogo(0, { saves: 3 }), jogo(1, { saves: 5 }), jogo(2, { saves: 4 })] },
  ];
  const fora = [{ fonte: "espn", jogos: [jogo(0), jogo(1), jogo(2)] }];
  const perfil = P.perfilDoConfronto({ casa, fora });
  const goleiro = perfil.grupos.find((g) => g.id === "goleiro");
  const saves = goleiro.metricas.find((m) => m.id === "defesas");
  assert.strictEqual(saves.casa.media, 4);
  assert.strictEqual(saves.fora, null);
  assert.strictEqual(saves.comparavel, false);
  assert.strictEqual(goleiro.indisponivel, true);
}

/* ---------------- 9. histórico vazio não quebra nem inventa ------------ */
{
  const perfil = P.perfilDoConfronto({ casa: [], fora: [{ fonte: "espn", jogos: [] }] });
  assert.strictEqual(perfil.amostra, 0);
  assert.deepStrictEqual(perfil.fontes, []);
  assert.ok(perfil.grupos.every((g) => g.indisponivel));
}

/* ---------------- 10. novos mercados: cartões, passes, laterais, t. meta -- */
{
  const jogos = [
    jogo(0, { yellow: 2, red: 0, passes: 500, throwIns: 20, goalKicks: 8 }),
    jogo(1, { yellow: 4, red: 1, passes: 420, throwIns: 18, goalKicks: null }),
    jogo(2, { yellow: 3, red: 0, passes: 480, throwIns: 22, goalKicks: 10 }),
  ];
  const cons = [{ fonte: "espn", jogos }];

  assert.strictEqual(P.resolverMetrica(cons, "cartoesAmarelos").media, 3);
  assert.strictEqual(P.resolverMetrica(cons, "cartoesVermelhos").media, 0.3);
  assert.strictEqual(P.resolverMetrica(cons, "passes").media, 466.7);

  /* Cartão vermelho zero É um dado (jogo sem expulsão) — só ausência é null. */
  assert.strictEqual(P.resolverMetrica(cons, "cartoesVermelhos").amostra, 3);

  /* A ESPN não publica laterais/tiros de meta: null, nunca 0. */
  assert.strictEqual(P.resolverMetrica(cons, "lateraisDeLinha"), null);
  assert.strictEqual(P.resolverMetrica(cons, "tirosDeMeta"), null);

  /* Sportmonks publica laterais (type 60) — a cascata usa quando existir. */
  const sm = [
    jogo(0, { throwIns: 20 }),
    jogo(1, { throwIns: 25 }),
    jogo(2, { throwIns: 21 }),
  ];
  const r = P.resolverMetrica([...cons, { fonte: "sportmonks", jogos: sm }], "lateraisDeLinha");
  assert.strictEqual(r.fonte, "sportmonks");
  assert.strictEqual(r.media, 22);
}

/* --------- 11. métrica opcional sem dado não vira linha de "Indisponível" -- */
{
  const cheios = [jogo(0, { shots: 12 }), jogo(1, { shots: 10 }), jogo(2, { shots: 14 })];
  const perfil = P.perfilDoConfronto({
    casa: [{ fonte: "espn", jogos: cheios }],
    fora: [{ fonte: "espn", jogos: cheios }],
  });
  const ids = perfil.grupos.flatMap((g) => g.metricas.map((m) => m.id));
  assert.ok(!ids.includes("lateraisDeLinha"));
  assert.ok(!ids.includes("tirosDeMeta"));

  /* Com número de um lado, a linha volta (e a barra fica oculta por não ser
     comparável, exatamente como em qualquer outra métrica de um lado só). */
  const comLaterais = [
    jogo(0, { throwIns: 20 }),
    jogo(1, { throwIns: 22 }),
    jogo(2, { throwIns: 24 }),
  ];
  const p2 = P.perfilDoConfronto({
    casa: [{ fonte: "sportmonks", jogos: comLaterais }],
    fora: [{ fonte: "sportmonks", jogos: comLaterais }],
  });
  const laterais = p2.grupos.flatMap((g) => g.metricas).find((m) => m.id === "lateraisDeLinha");
  assert.strictEqual(laterais.casa.media, 22);
  assert.strictEqual(laterais.comparavel, true);
}

/* --------- 12. Raio-X AVANÇADO: o que a ESPN publica entra de verdade ----- */
{
  const jogos = [
    jogo(0, { blockedShots: 3, interceptions: 9, clearances: 20, crosses: 18, longBalls: 55, accuratePasses: 410, passPct: 84 }),
    jogo(1, { blockedShots: 5, interceptions: 7, clearances: 24, crosses: 22, longBalls: 60, accuratePasses: 380, passPct: 79 }),
    jogo(2, { blockedShots: 4, interceptions: 8, clearances: 22, crosses: 20, longBalls: 50, accuratePasses: 400, passPct: 82 }),
  ];
  const cons = [{ fonte: "espn", jogos }];

  assert.strictEqual(P.resolverMetrica(cons, "finalizacoesBloqueadas").media, 4);
  assert.strictEqual(P.resolverMetrica(cons, "interceptacoes").media, 8);
  assert.strictEqual(P.resolverMetrica(cons, "rebatidas").media, 22);
  assert.strictEqual(P.resolverMetrica(cons, "cruzamentos").media, 20);
  assert.strictEqual(P.resolverMetrica(cons, "passesLongos").media, 55);
  assert.strictEqual(P.resolverMetrica(cons, "passesCertos").media, 396.7);
  assert.strictEqual(P.resolverMetrica(cons, "precisaoPasses").media, 81.7);

  /* Precisão de passe carrega o sufixo "%" para a UI não escrever "81.7 jogos". */
  const perfil = P.perfilDoConfronto({ casa: cons, fora: cons });
  const precisao = perfil.grupos.flatMap((g) => g.metricas).find((m) => m.id === "precisaoPasses");
  assert.strictEqual(precisao.sufixo, "%");
}

/* ---- 13. métrica sem fornecedor NUNCA vira número e é marcada na UI ----- */
{
  /* Payload "tentador": xGOT/enfrentado é lido pelo parser, mas só conta quando
     a fonte declara publicar — o que a ESPN não faz. Campo presente em fonte
     que não o publica continua `null`. */
  const jogos = [jogo(0, { xgOtA: 1.8 }), jogo(1, { xgOtA: 2.1 }), jogo(2, { xgOtA: 1.5 })];
  assert.strictEqual(P.resolverMetrica([{ fonte: "espn", jogos }], "xgOtEnfrentado"), null);
  assert.strictEqual(P.resolverMetrica([{ fonte: "api-football", jogos }], "xgOtEnfrentado"), null);

  const perfil = P.perfilDoConfronto({ casa: [{ fonte: "espn", jogos }], fora: [{ fonte: "espn", jogos }] });
  const planas = perfil.grupos.flatMap((g) => g.metricas);
  /* Ainda sem fornecedor conhecido — estas SEGUEM marcadas `semFonte`. */
  for (const id of ["grandesChances", "duelosGanhos", "errosQueViraramFinalizacao", "xgOtEnfrentado"]) {
    const m = planas.find((x) => x.id === id);
    assert.ok(m, `${id} deveria estar declarada no painel`);
    assert.strictEqual(m.semFonte, true, `${id} deveria vir marcada semFonte`);
    assert.strictEqual(m.casa, null, `${id} não pode ter número`);
    assert.strictEqual(m.fora, null, `${id} não pode ter número`);
  }
}

/* ---- 15. Raio-X AVANÇADO: o que o parser entrega aparece nos grupos ---- */
{
  /* Jogos como o `statsAvancadasEspn` deixa (valores publicados). */
  const casa = [
    {
      fonte: "espn",
      jogos: [
        jogo(0, { xgF: 1.8, xgOtF: 1.2, hitWoodwork: 1, finalThirdPasses: 120, goalsPrevented: 0.4 }),
        jogo(1, { xgF: 2.0, xgOtF: 1.6, hitWoodwork: 0, finalThirdPasses: 140, goalsPrevented: 0.8 }),
        jogo(2, { xgF: 1.0, xgOtF: 1.0, hitWoodwork: 2, finalThirdPasses: 100, goalsPrevented: 0.0 }),
      ],
    },
  ];
  const fora = [
    {
      fonte: "espn",
      jogos: [
        jogo(0, { xgF: 0.6, xgOtF: 0.5, hitWoodwork: 0, finalThirdPasses: 70, goalsPrevented: -0.2 }),
        jogo(1, { xgF: 0.9, xgOtF: 0.7, hitWoodwork: 1, finalThirdPasses: 80, goalsPrevented: 0.1 }),
        jogo(2, { xgF: 0.8, xgOtF: 0.6, hitWoodwork: 0, finalThirdPasses: 60, goalsPrevented: 0.3 }),
      ],
    },
  ];
  const perfil = P.perfilDoConfronto({ casa, fora });
  const acha = (id) => perfil.grupos.flatMap((g) => g.metricas).find((m) => m.id === id);

  assert.strictEqual(acha("xg").casa.media, 1.6);
  assert.strictEqual(acha("xg").fora.media, 0.8);
  assert.strictEqual(acha("xgOt").casa.media, 1.3);
  assert.strictEqual(acha("bolasNaTrave").casa.media, 1);
  assert.strictEqual(acha("passesTercoFinal").casa.media, 120);
  assert.strictEqual(acha("golsEvitados").casa.media, 0.4);
  assert.strictEqual(acha("golsEvitados").fora.media, 0.1, "gols evitados negativo não é descartado nem zerado");

  /* Cada um no grupo certo: é o que o acordeão da UI usa para montar a tela. */
  const grupoDe = (id) => perfil.grupos.find((g) => g.metricas.some((m) => m.id === id)).id;
  assert.strictEqual(grupoDe("xg"), "ataque");
  assert.strictEqual(grupoDe("xgOt"), "ataque");
  assert.strictEqual(grupoDe("passesTercoFinal"), "posse");
  assert.strictEqual(grupoDe("golsEvitados"), "goleiro");
  assert.deepStrictEqual(perfil.grupos.map((g) => g.label), ["Ataque", "Posse", "Defesa", "Goleiro"]);

  /* Mesmo payload, campos NULOS (é o que a ESPN manda HOJE): nada de 0. */
  const vazio = [jogo(0), jogo(1), jogo(2)];
  const semDado = P.perfilDoConfronto({ casa: [{ fonte: "espn", jogos: vazio }], fora: [{ fonte: "espn", jogos: vazio }] });
  for (const id of ["xg", "xgOt", "bolasNaTrave", "passesTercoFinal", "golsEvitados"]) {
    const m = semDado.grupos.flatMap((g) => g.metricas).find((x) => x.id === id);
    assert.strictEqual(m.casa, null, `${id}: ausência não vira 0`);
    assert.strictEqual(m.fora, null, `${id}: ausência não vira 0`);
    assert.strictEqual(m.comparavel, false, `${id}: sem os dois lados não há barra`);
  }
  /* E o grupo inteiro do goleiro fica "Indisponível" em vez de mostrar 0,0. */
  const goleiro = semDado.grupos.find((g) => g.id === "goleiro");
  assert.strictEqual(goleiro.indisponivel, true);
}

/* ---- 14. xG só aceita o OFICIAL (API-Football), nunca estimativa ------ */
{
  /* `xgEst` é estimativa do app: não pode virar "xG" no painel. */
  const estimado = [jogo(0, { xgEst: 1.9 }), jogo(1, { xgEst: 2.2 }), jogo(2, { xgEst: 1.4 })];
  assert.strictEqual(P.resolverMetrica([{ fonte: "espn", jogos: estimado }], "xg"), null);

  const oficial = [jogo(0, { xgF: 1.8 }), jogo(1, { xgF: 2.4 }), jogo(2, { xgF: 1.3 })];
  const r = P.resolverMetrica([{ fonte: "api-football", jogos: oficial }], "xg");
  assert.strictEqual(r.media, 1.8);
  assert.strictEqual(r.fonte, "api-football");
}

console.log("✅ perfilConfronto ok — cascata, amostra mínima e Indisponível sem zero inventado");
