/* Suíte: src/lib/statsAvancadas.ts — parser das estatísticas avançadas de time
 *
 * Contexto real: o Raio-X Estatístico (nível Flashscore) precisa de xG, xGOT,
 * finalizações na trave, passes no terço final, desarmes, interceptações,
 * defesas do goleiro e gols evitados. Os payloads abaixo foram RECORTADOS das
 * APIs de verdade:
 *
 *  - ESPN (`boxscore.teams[].statistics`, jogo Everton x Fulham, eng.1): publica
 *    `totalTackles`, `interceptions`, `saves` — e NÃO publica xG, xGOT, trave,
 *    terço final nem gols evitados. É o caso "fonte ausente" que a UI precisa
 *    enxergar como `null`, não como 0.
 *  - Sportmonks (`fixture.statistics` com `include=statistics.type`, fixture
 *    19722066): devolve Corners/Possession/Goals/Cards/Dribbles e mais nada.
 *
 * O que esta suíte protege:
 *  1. nenhuma métrica ausente vira 0;
 *  2. lado certo (casa/visitante) mesmo quando o time da casa não é o primeiro
 *     item do boxscore;
 *  3. nomes alternativos capturados quando a fonte passar a publicá-los;
 *  4. payload vazio/nulo não explode.
 */
const assert = require("node:assert");
const {
  statsAvancadasEspn,
  statsAvancadasSportmonks,
  AVANCADO_VAZIO,
  METRICAS_AVANCADAS,
} = require("./statsAvancadas.js");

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

/* ------------------------------------------------------------------ ESPN --- */

/** Boxscore REAL (Everton x Fulham, eng.1, event 401879212) — sem métrica avançada. */
const ESPN_REAL = {
  boxscore: {
    teams: [
      {
        team: { id: "368" },
        statistics: [
          { name: "foulsCommitted", displayValue: "5" },
          { name: "wonCorners", displayValue: "11" },
          { name: "saves", displayValue: "4" },
          { name: "totalShots", displayValue: "20" },
          { name: "shotsOnTarget", displayValue: "6" },
          { name: "totalPasses", displayValue: "438" },
          { name: "totalTackles", displayValue: "9" },
          { name: "interceptions", displayValue: "9" },
        ],
      },
      {
        team: { id: "370" },
        statistics: [
          { name: "foulsCommitted", displayValue: "12" },
          { name: "wonCorners", displayValue: "5" },
          { name: "saves", displayValue: "4" },
          { name: "totalShots", displayValue: "15" },
          { name: "shotsOnTarget", displayValue: "6" },
          { name: "totalPasses", displayValue: "484" },
          { name: "totalTackles", displayValue: "9" },
          { name: "interceptions", displayValue: "11" },
        ],
      },
    ],
  },
};

teste("ESPN: desarmes/interceptações/defesas saem do boxscore real", () => {
  const s = statsAvancadasEspn(ESPN_REAL, "368");
  assert.strictEqual(s.home.desarmes, 9);
  assert.strictEqual(s.home.interceptacoes, 9);
  assert.strictEqual(s.home.defesas, 4);
  assert.strictEqual(s.away.desarmes, 9);
  assert.strictEqual(s.away.interceptacoes, 11);
  assert.strictEqual(s.away.defesas, 4);
});

teste("ESPN: métrica que a fonte não manda é null, nunca 0", () => {
  const s = statsAvancadasEspn(ESPN_REAL, "368");
  assert.strictEqual(s.home.xg, null);
  assert.strictEqual(s.home.xgOt, null);
  assert.strictEqual(s.home.finalizacoesNaTrave, null);
  assert.strictEqual(s.home.passesTercoFinal, null);
  assert.strictEqual(s.home.golsEvitados, null);
});

teste("ESPN: lado certo quando o mandante NÃO é o primeiro do boxscore", () => {
  const s = statsAvancadasEspn(ESPN_REAL, "370");
  assert.strictEqual(s.home.desarmes, 9, "Fulham: 9 desarmes");
  assert.strictEqual(s.home.interceptacoes, 11, "Fulham: 11 interceptações");
  assert.strictEqual(s.away.interceptacoes, 9, "Everton: 9 interceptações");
});

/** Payload com os nomes avançados (para o dia em que a fonte publicar). */
const ESPN_AVANCADO = {
  boxscore: {
    teams: [
      {
        team: { id: "10" },
        statistics: [
          { name: "expectedGoals", displayValue: "1.87" },
          { name: "expectedGoalsOnTarget", displayValue: "1.24" },
          { name: "hitWoodwork", displayValue: "2" },
          { name: "totalFinalThirdPasses", displayValue: "118" },
          { name: "totalTackles", displayValue: "17" },
          { name: "interceptions", displayValue: "11" },
          { name: "saves", displayValue: "3" },
          { name: "goalsPrevented", displayValue: "0.62" },
        ],
      },
      {
        team: { id: "20" },
        statistics: [
          { name: "expectedGoals", displayValue: "0.44" },
          { name: "expectedGoalsOnTarget", displayValue: "0.31" },
          { name: "hitWoodwork", displayValue: "1" },
          { name: "totalFinalThirdPasses", displayValue: "61" },
          { name: "totalTackles", displayValue: "8" },
          { name: "interceptions", displayValue: "6" },
          { name: "saves", displayValue: "5" },
          { name: "goalsPrevented", displayValue: "-0.15" },
        ],
      },
    ],
  },
};

teste("ESPN: as 8 métricas avançadas são extraídas quando existem", () => {
  const s = statsAvancadasEspn(ESPN_AVANCADO, "10");
  assert.deepStrictEqual(s.home, {
    xg: 1.87,
    xgOt: 1.24,
    finalizacoesNaTrave: 2,
    passesTercoFinal: 118,
    desarmes: 17,
    interceptacoes: 11,
    defesas: 3,
    golsEvitados: 0.62,
  });
  assert.strictEqual(s.away.xg, 0.44);
  assert.strictEqual(s.away.golsEvitados, -0.15, "gols evitados negativo é válido");
});

teste("ESPN: nomes alternativos (xg/xgot/woodwork/finalThirdPasses) também casam", () => {
  const alt = {
    boxscore: {
      teams: [
        {
          team: { id: "1" },
          statistics: [
            { name: "xg", displayValue: "0.9" },
            { name: "xGOT", displayValue: "0.5" },
            { name: "shotsOffPost", displayValue: "1" },
            { name: "finalThirdPasses", displayValue: "70" },
            { name: "tackles", displayValue: "6" },
          ],
        },
      ],
    },
  };
  const s = statsAvancadasEspn(alt, "1");
  assert.strictEqual(s.home.xg, 0.9);
  assert.strictEqual(s.home.xgOt, 0.5);
  assert.strictEqual(s.home.finalizacoesNaTrave, 1);
  assert.strictEqual(s.home.passesTercoFinal, 70);
  assert.strictEqual(s.home.desarmes, 6, "cai no alias `tackles` quando falta `totalTackles`");
});

teste("ESPN: valor vazio, '-' ou zerado não viram 0", () => {
  const sujo = {
    boxscore: {
      teams: [
        {
          team: { id: "1" },
          statistics: [
            { name: "expectedGoals", displayValue: "" },
            { name: "expectedGoalsOnTarget", displayValue: "-" },
            { name: "goalKicks", displayValue: "3" },
          ],
        },
      ],
    },
  };
  const s = statsAvancadasEspn(sujo, "1");
  assert.strictEqual(s.home.xg, null);
  assert.strictEqual(s.home.xgOt, null);
});

teste("ESPN: payload nulo/sem boxscore devolve tudo null sem explodir", () => {
  for (const payload of [null, undefined, {}, { boxscore: {} }, { boxscore: { teams: [] } }]) {
    const s = statsAvancadasEspn(payload, "1");
    for (const m of METRICAS_AVANCADAS) {
      assert.strictEqual(s.home[m], null, `home.${m}`);
      assert.strictEqual(s.away[m], null, `away.${m}`);
    }
  }
});

/* ------------------------------------------------------------- Sportmonks --- */

/** Linhas REAIS do fixture 19722066 (Newcastle x Sunderland). */
const SM_REAL = [
  { type_id: 34, participant_id: 20, location: "home", data: { value: 16 }, type: { name: "Corners", code: "CORNERS", developer_name: "CORNERS" } },
  { type_id: 34, participant_id: 3, location: "away", data: { value: 0 }, type: { name: "Corners", code: "CORNERS", developer_name: "CORNERS" } },
  { type_id: 45, participant_id: 20, location: "home", data: { value: 69 }, type: { name: "Ball Possession %", code: "BALL_POSSESSION" } },
  { type_id: 52, participant_id: 20, location: "home", data: { value: 0 }, type: { name: "Goals", code: "GOALS" } },
  { type_id: 84, participant_id: 20, location: "home", data: { value: 2 }, type: { name: "Yellowcards", code: "YELLOWCARDS" } },
];

teste("Sportmonks: payload real não tem métrica avançada → tudo null (nada inventado)", () => {
  const s = statsAvancadasSportmonks(SM_REAL, { casaId: 20, foraId: 3 });
  for (const m of METRICAS_AVANCADAS) {
    assert.strictEqual(s.home[m], null, `home.${m}`);
    assert.strictEqual(s.away[m], null, `away.${m}`);
  }
});

/** Mesmas linhas, com os tipos avançados que o plano completo publicaria. */
const SM_AVANCADO = [
  { type_id: 42, participant_id: 20, location: "home", data: { value: 14 }, type: { name: "Expected Goals", code: "EXPECTED_GOALS" } },
  { type_id: 42, participant_id: 3, location: "away", data: { value: "0.75" }, type: { name: "Expected Goals", code: "EXPECTED_GOALS" } },
  { type_id: 43, participant_id: 20, location: "home", data: { value: 1.1 }, type: { name: "Expected Goals on Target", code: "XGOT" } },
  { type_id: 44, participant_id: 20, location: "home", data: { value: 2 }, type: { name: "Shots Off The Post", code: "SHOTS_OFF_POST" } },
  { type_id: 61, participant_id: 20, location: "home", data: { value: 132 }, type: { name: "Passes In Final Third", code: "PASSES_FINAL_THIRD" } },
  { type_id: 78, participant_id: 20, location: "home", data: { value: 19 }, type: { name: "Tackles", code: "TACKLES" } },
  { type_id: 3, participant_id: 20, location: "home", data: { value: 12 }, type: { name: "Interceptions", code: "INTERCEPTIONS" } },
  { type_id: 54, participant_id: 20, location: "home", data: { value: 5 }, type: { name: "Saves", code: "SAVES" } },
  { type_id: 9, participant_id: 20, location: "home", data: { value: 0.84 }, type: { name: "Goals Prevented", code: "GOALS_PREVENTED" } },
  { type_id: 78, participant_id: 3, location: "away", data: { value: 7 }, type: { name: "Tackles", code: "TACKLES" } },
  { type_id: 3, participant_id: 3, location: "away", data: { value: 4 }, type: { name: "Interceptions", code: "INTERCEPTIONS" } },
];

teste("Sportmonks: extrai as 8 métricas avançadas por lado", () => {
  const s = statsAvancadasSportmonks(SM_AVANCADO, { casaId: 20, foraId: 3 });
  assert.strictEqual(s.home.xg, 14);
  assert.strictEqual(s.home.xgOt, 1.1);
  assert.strictEqual(s.home.finalizacoesNaTrave, 2);
  assert.strictEqual(s.home.passesTercoFinal, 132);
  assert.strictEqual(s.home.desarmes, 19);
  assert.strictEqual(s.home.interceptacoes, 12);
  assert.strictEqual(s.home.defesas, 5);
  assert.strictEqual(s.home.golsEvitados, 0.84);
  assert.strictEqual(s.away.xg, 0.75, "string numérica é aceita");
  assert.strictEqual(s.away.desarmes, 7);
  assert.strictEqual(s.away.xgOt, null, "o visitante não publicou xGOT");
  assert.strictEqual(s.away.defesas, null);
});

teste("Sportmonks: sem `location`, o lado vem do participant_id", () => {
  const semLoc = [
    { participant_id: 20, data: { value: 11 }, type: { name: "Tackles" } },
    { participant_id: 3, data: { value: 22 }, type: { name: "Tackles" } },
  ];
  const s = statsAvancadasSportmonks(semLoc, { casaId: 20, foraId: 3 });
  assert.strictEqual(s.home.desarmes, 11);
  assert.strictEqual(s.away.desarmes, 22);
});

teste("Sportmonks: linha sem lado identificável é ignorada (não é atribuída por chute)", () => {
  const orfa = [{ participant_id: 999, data: { value: 30 }, type: { name: "Tackles" } }];
  const s = statsAvancadasSportmonks(orfa, { casaId: 20, foraId: 3 });
  assert.strictEqual(s.home.desarmes, null);
  assert.strictEqual(s.away.desarmes, null);
});

teste("Sportmonks: aceita `value` cru e `developer_name` como nome", () => {
  const cru = [
    { location: "home", value: "3", type: { developer_name: "GOALKEEPER_SAVES" } },
    { location: "home", data: { value: 0 }, type: { name: "Goals Prevented" } },
  ];
  const s = statsAvancadasSportmonks(cru, {});
  assert.strictEqual(s.home.defesas, 3);
  assert.strictEqual(s.home.golsEvitados, 0, "zero publicado pela fonte é 0 de verdade");
});

teste("Sportmonks: lista vazia/ausente devolve os 8 campos nulos", () => {
  for (const linhas of [null, undefined, [], "lixo"]) {
    const s = statsAvancadasSportmonks(linhas, { casaId: 1, foraId: 2 });
    assert.deepStrictEqual(s.home, AVANCADO_VAZIO);
    assert.deepStrictEqual(s.away, AVANCADO_VAZIO);
  }
});

teste("Sportmonks: primeira linha de um tipo ganha (não sobrescreve com duplicata)", () => {
  const dup = [
    { location: "home", data: { value: 9 }, type: { name: "Tackles" } },
    { location: "home", data: { value: 1 }, type: { name: "Tackles" } },
  ];
  const s = statsAvancadasSportmonks(dup, {});
  assert.strictEqual(s.home.desarmes, 9);
});

console.log(`\n${ok} teste(s) verde(s)`);
