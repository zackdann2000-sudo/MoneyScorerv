/**
 * Testes da camada pura `camadas.ts`.
 *
 * Sem rede, sem banco: histórico sintético + odds de mentira. O que se prova
 * aqui é o contrato que a tela promete:
 *   · só entra camada com dado (nada de "5 de 5" com 3 camadas);
 *   · o consenso é a MÉDIA das disponíveis, não a mais votada;
 *   · `apontam` é contagem, e o mínimo de 3 camadas é respeitado;
 *   · sem odds da Pinnacle a camada de mercado some SEM derrubar o painel.
 */
/*
 * Rodar sozinho:
 *   ./scripts/unit-tests.sh camadas
 */
const assert = require("node:assert/strict");

const build = require("./camadas.js");
const buildMotor = require("./model.js");

let ok = 0;
const t = (nome, fn) => {
  try {
    fn();
    ok++;
    console.log("✅ " + nome);
  } catch (e) {
    console.error("❌ " + nome);
    throw e;
  }
};

/** Jogo sintético. `xg` opcional porque nem toda fonte traz. */
function jogo({ id, home, gf, ga, xg = null, oppXg = null }) {
  return {
    id,
    date: "2026-11-01",
    league: "bra.1",
    home,
    gf,
    ga,
    res: gf > ga ? "V" : gf === ga ? "E" : "D",
    xgEst: xg,
    oppXgEst: oppXg,
    xgF: xg,
    xgA: oppXg,
    xgFonte: xg != null ? "api-football" : null,
    corners: 5,
    oppCorners: 5,
    yellow: 2,
    red: 0,
    oppYellow: 2,
    oppRed: 0,
    fouls: 12,
    oppFouls: 12,
    sot: 4,
    oppSot: 4,
    shots: 10,
    poss: 50,
    htGf: 0,
    htGa: 0,
    offsides: 2,
  };
}

/** 10 jogos com xG, alternando mando. */
function historico(prefixo, gols, sofridos, xgF, xgA) {
  return Array.from({ length: 10 }, (_, i) =>
    jogo({ id: `${prefixo}${i}`, home: i % 2 === 0, gf: gols, ga: sofridos, xg: xgF, oppXg: xgA }),
  );
}

const NOMES = { home: "Mandante FC", away: "Visitante EC" };

const ODDS = { home: 2.1, draw: 3.4, away: 3.4 };

/* ---------------------------------------------------------------- */
/* 1. Cinco camadas com dado completo                                */
/* ---------------------------------------------------------------- */

t("painel completo: cinco camadas disponíveis e consenso ok", () => {
  const p = build.montarPainelCamadas(
    {
      homeGames: historico("h", 2, 1, 1.9, 1.0),
      awayGames: historico("a", 1, 1, 1.1, 1.2),
      odds: ODDS,
      motor: { probs: { home: 0.5, draw: 0.28, away: 0.22 }, lambdaHome: 1.6, lambdaAway: 1.0 },
    },
    NOMES,
  );
  assert.equal(p.camadas.length, 5, "sempre 5 linhas na tela, mesmo se alguma faltar dado");
  assert.equal(p.camadas.filter((c) => c.disponivel).length, 5);
  assert.equal(p.consenso.status, "ok");
  assert.equal(p.consenso.total, 5);
  assert.ok(p.consenso.apontam >= 1 && p.consenso.apontam <= 5);
  assert.match(p.consenso.selo, /^\d de 5 camadas apontam /);
  const soma = p.consenso.probs.home + p.consenso.probs.draw + p.consenso.probs.away;
  assert.ok(Math.abs(soma - 1) < 1e-9, "consenso normalizado: soma 1");
});

/* ---------------------------------------------------------------- */
/* 2. Sem odds: mercado cai, painel continua                          */
/* ---------------------------------------------------------------- */

t("sem odds da Pinnacle: camada de mercado sai do consenso com motivo", () => {
  const p = build.montarPainelCamadas(
    {
      homeGames: historico("h", 2, 1, 1.9, 1.0),
      awayGames: historico("a", 1, 1, 1.1, 1.2),
      odds: null,
      motor: { probs: { home: 0.5, draw: 0.28, away: 0.22 }, lambdaHome: 1.6, lambdaAway: 1.0 },
    },
    NOMES,
  );
  const mercado = p.camadas.find((c) => c.key === "mercado");
  assert.equal(mercado.disponivel, false);
  assert.match(mercado.motivo, /Pinnacle|não cotou/);
  assert.equal(mercado.probs, null);
  assert.equal(p.consenso.status, "ok");
  assert.equal(p.consenso.total, 4, "o total reflete as camadas que existem: 4 de 4");
  assert.match(p.consenso.selo, /de 4 camadas/);
});

/* ---------------------------------------------------------------- */
/* 3. Sem xG: camada xG cai e não inventa número                      */
/* ---------------------------------------------------------------- */

t("sem xG: camada xG indisponível com motivo, sem valor inventado", () => {
  const semXg = (p) => Array.from({ length: 10 }, (_, i) => jogo({ id: p + i, home: i % 2 === 0, gf: 1, ga: 1 }));
  const p = build.montarPainelCamadas(
    {
      homeGames: semXg("h"),
      awayGames: semXg("a"),
      odds: ODDS,
      motor: { probs: { home: 0.4, draw: 0.3, away: 0.3 }, lambdaHome: 1.3, lambdaAway: 1.2 },
    },
    NOMES,
  );
  const xg = p.camadas.find((c) => c.key === "xg");
  assert.equal(xg.disponivel, false);
  assert.equal(xg.probs, null);
  assert.match(xg.motivo, /xG/);
  assert.equal(p.consenso.total, 4);
});

/* ---------------------------------------------------------------- */
/* 4. Amostra curta: abaixo do mínimo, camada não entra               */
/* ---------------------------------------------------------------- */

t("amostra curta (3 jogos) não publica camada de histórico", () => {
  const curto = Array.from({ length: 3 }, (_, i) => jogo({ id: "c" + i, home: i % 2 === 0, gf: 2, ga: 1, xg: 1.5, oppXg: 1 }));
  const p = build.montarPainelCamadas(
    { homeGames: curto, awayGames: curto, odds: ODDS, motor: null },
    NOMES,
  );
  const poisson = p.camadas.find((c) => c.key === "poisson");
  assert.equal(poisson.disponivel, false);
  assert.match(poisson.motivo, /amostra curta/);
  // só mercado sobrou → menos de 3 camadas → sem consenso
  assert.equal(p.consenso.status, "dados_insuficientes");
  assert.equal(p.consenso.apontam, 0);
  assert.match(p.consenso.selo, /Painel incompleto/);
});

/* ---------------------------------------------------------------- */
/* 5. Consenso é MÉDIA, não votação                                   */
/* ---------------------------------------------------------------- */

t("consenso é a média das camadas disponíveis", () => {
  const p = build.montarPainelCamadas(
    { homeGames: historico("h", 2, 1, 1.9, 1.0), awayGames: historico("a", 1, 1, 1.1, 1.2), odds: ODDS, motor: null },
    NOMES,
  );
  const disp = p.camadas.filter((c) => c.probs != null);
  const esperadoHome = disp.reduce((s, c) => s + c.probs.home, 0) / disp.length;
  assert.ok(Math.abs(p.consenso.probs.home - esperadoHome) < 1e-9, "consenso.home = média das camadas");
});

/* ---------------------------------------------------------------- */
/* 6. Mercado sem margem: soma 1 e respeita o favorito               */
/* ---------------------------------------------------------------- */

t("camada de mercado remove o overround e soma 1", () => {
  const p = build.montarPainelCamadas(
    { homeGames: historico("h", 2, 1, 1.9, 1.0), awayGames: historico("a", 1, 1, 1.1, 1.2), odds: ODDS, motor: null },
    NOMES,
  );
  const m = p.camadas.find((c) => c.key === "mercado");
  assert.equal(m.disponivel, true);
  const soma = m.probs.home + m.probs.draw + m.probs.away;
  assert.ok(Math.abs(soma - 1) < 1e-9);
  // 2.10 é a menor odd → maior probabilidade implícita
  assert.equal(m.pick, "home");
});

/* ---------------------------------------------------------------- */
/* 7. Oposição e divergência são calculadas, não decoradas            */
/* ---------------------------------------------------------------- */

t("divergência e oposição existem quando o painel está ok", () => {
  const p = build.montarPainelCamadas(
    {
      homeGames: historico("h", 2, 1, 1.9, 1.0),
      awayGames: historico("a", 1, 1, 1.1, 1.2),
      odds: { home: 5.0, draw: 3.6, away: 1.6 },
      motor: { probs: { home: 0.5, draw: 0.28, away: 0.22 }, lambdaHome: 1.6, lambdaAway: 1.0 },
    },
    NOMES,
  );
  assert.ok(p.consenso.divergencia >= 0);
  assert.ok(p.consenso.oposicao, "há oposição identificada");
  assert.notEqual(p.consenso.oposicao.lado, p.consenso.pick);
  assert.ok(p.consenso.oposicao.prob > 0);
});

/* ---------------------------------------------------------------- */
/* 8. Grade de Poisson: distribuição válida e determinística         */
/* ---------------------------------------------------------------- */

t("distribuicao1X2 devolve probabilidades que somam 1", () => {
  const d = build.distribuicao1X2(1.5, 1.1);
  const soma = d.home + d.draw + d.away;
  assert.ok(Math.abs(soma - 1) < 1e-9);
  assert.ok(d.home > d.away, "quem tem λ maior é favorito");
  assert.ok(d.draw > 0 && d.draw < 0.5, "empate em faixa plausível");
});

t("Dixon-Coles move a massa de placar baixo e a grade segue somando 1", () => {
  /* ATENÇÃO À CONVENÇÃO: o motor usa `RHO = -0,06` e a `dcTau` do `model.ts`
     aplica `1 - lh*la*RHO` no 0-0 e `1 - RHO` no 1-1 — ou seja, com rho
     NEGATIVO o efeito é AUMENTAR 0-0 e 1-1 e reduzir 1-0/0-1. É o oposto do
     sinal clássico de Dixon-Coles (que reduz os empates baixos). O teste prova
     o comportamento REAL do motor, não o do livro: mudar o sinal mudaria todo
     pick publicado, então isso é decisão de produto, não de teste. */
  const semDc = build.distribuicao1X2(1.3, 1.1, null);
  const comDc = build.distribuicao1X2(1.3, 1.1, -0.06);
  assert.ok(comDc.draw > semDc.draw, "com rho negativo o empate sobe neste cenário");
  assert.ok(Math.abs(semDc.draw - comDc.draw) < 0.02, "o ajuste é fino, não reescreve a leitura");
  const soma = comDc.home + comDc.draw + comDc.away;
  assert.ok(Math.abs(soma - 1) < 1e-9);
});

/* ---------------------------------------------------------------- */
/* 9. Paridade com o motor — o bug que este teste existe para pegar   */
/* ---------------------------------------------------------------- */

t("réplica da grade bate com o runModel em λ baixo E em λ alto", () => {
  /* O script `rho:impacto` truncava a grade em 7 enquanto o motor truncava em
     8. Em λ baixo a diferença era invisível; em λ alto chegava a 0,8 p.p. — e
     passou despercebida até um jogo de muitos gols aparecer na amostra.

     Tolerância de 0,1 p.p. por DOIS arredondamentos do próprio motor:
       · `lambdaHome: +lh.toFixed(2)` — o λ que sai do `runModel` tem 2 casas,
         então a réplica parte de um λ ligeiramente diferente do usado na grade
         original (≈0,02–0,06 p.p. de efeito);
       · `probs: +pH.toFixed(4)` — 4 casas nas probabilidades publicadas.

     A folga é apertada o bastante para o bug de truncamento (0,8 p.p.) falhar
     por 8× — que é o que este teste existe para impedir. */
  const TOL = 1e-3; // 0,1 p.p.
  const casos = [
    { nome: "λ baixo", hg: historico("lb", 1, 1, 0.9, 1.0), ag: historico("la", 1, 1, 1.0, 0.9) },
    { nome: "λ alto", hg: historico("ab", 4, 2, 3.2, 2.2), ag: historico("aa", 3, 2, 2.9, 2.4) },
  ];

  for (const caso of casos) {
    const a = buildMotor.runModel(caso.nome, caso.nome, caso.hg, caso.ag, 2.65);
    assert.equal(a.status, "ok");
    const d = build.distribuicao1X2(a.lambdaHome, a.lambdaAway, buildMotor.RHO);
    const maior = Math.max(
      Math.abs(d.home - a.probs.home),
      Math.abs(d.draw - a.probs.draw),
      Math.abs(d.away - a.probs.away),
    );
    assert.ok(
      maior < TOL,
      `${caso.nome}: réplica divergiu ${(maior * 100).toFixed(3)} p.p. do runModel (λ ${a.lambdaHome.toFixed(2)}/${a.lambdaAway.toFixed(2)})`,
    );
  }
});

console.log(`\n✅ camadas: ${ok} verificações passaram`);
