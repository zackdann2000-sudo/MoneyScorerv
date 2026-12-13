const assert = require("assert");
const {
  calcularPadraoConsistente,
  JANELA_PADRAO_MAX,
  MIN_AMOSTRA_GERAL,
  MIN_AMOSTRA_MANDO,
} = require("./padraoConsistente.js");

function jogo(i, overrides = {}) {
  const dia = String(i + 1).padStart(2, "0");
  return {
    date: `2026-10-${dia}T20:00:00Z`,
    home: i % 2 === 0,
    gf: 1,
    ga: 1,
    htGf: 0,
    htGa: 0,
    fouls: 8,
    oppFouls: 8,
    poss: 45,
    corners: 3,
    oppCorners: 3,
    shots: 8,
    sot: 2,
    yellow: 1,
    red: 0,
    passPct: 74,
    ...overrides,
  };
}

/* 1. Encontra padrão 100% e desempata por especificidade (12+ > 10+) */
{
  const jogos = Array.from({ length: 14 }, (_, i) =>
    jogo(i, { fouls: 13, gf: i % 3 === 0 ? 0 : 1, ga: 1 }),
  );
  const res = calcularPadraoConsistente(jogos, { teamName: "Flamengo" });
  assert.ok(res.principal, "deveria detectar padrão principal");
  assert.strictEqual(res.principal.id, "fouls_12_plus");
  assert.strictEqual(res.principal.acertos, 14);
  assert.strictEqual(res.principal.total, 14);
  assert.strictEqual(res.principal.porcentagem, 100);
  assert.strictEqual(res.principal.media, 13);
  assert.strictEqual(res.principal.serie.length, 14);
  assert.ok(res.principal.serie.every((v) => v === 1));
  assert.ok(res.principal.descricaoBase.includes("Flamengo"));
  assert.ok(res.principal.descricaoBase.includes("14 de 14 partidas"));
  assert.ok(res.principal.descricaoBase.includes("13,0 faltas/jogo"));
}

/* 2. null, undefined, NaN e string vazia NUNCA viram 0 nem contaminam o denominador */
{
  const jogos = [
    // 10 jogos com 11 faltas (100% em 10+ faltas)
    ...Array.from({ length: 10 }, (_, i) => jogo(i, { fouls: 11, gf: 0, ga: 2 })),
    // 5 jogos sem estatística de faltas (null, undefined, NaN, "")
    jogo(10, { fouls: null, gf: 0, ga: 2 }),
    jogo(11, { fouls: undefined, gf: 0, ga: 2 }),
    jogo(12, { fouls: Number.NaN, gf: 0, ga: 2 }),
    jogo(13, { fouls: "", gf: 0, ga: 2 }),
    jogo(14, { fouls: null, gf: 0, ga: 2 }),
  ];

  const res = calcularPadraoConsistente(jogos, { teamName: "Palmeiras" });
  assert.ok(res.principal);
  assert.strictEqual(res.principal.id, "fouls_10_plus");
  assert.strictEqual(res.principal.acertos, 10);
  assert.strictEqual(res.principal.total, 10, "null/NaN/string vazia não podem entrar no denominador");
  assert.strictEqual(res.principal.porcentagem, 100);
  assert.strictEqual(res.principal.media, 11);
}

/* 3. Amostra curta: menos que MIN_AMOSTRA_GERAL não publica 100% enganoso */
{
  const curtos = Array.from({ length: MIN_AMOSTRA_GERAL - 1 }, (_, i) =>
    jogo(i, { fouls: 15, poss: 65, gf: 3, ga: 0 }),
  );
  const res = calcularPadraoConsistente(curtos, { ladoProximoJogo: "casa" });
  assert.strictEqual(res.principal, null, "amostra abaixo de MIN_AMOSTRA_GERAL deve retornar null");
  assert.strictEqual(res.alternativos.length, 0);
}

/* 4. Amostra parcial em métrica específica: 10 jogos no total, mas só 5 com posse */
{
  const jogos = Array.from({ length: 10 }, (_, i) =>
    jogo(i, {
      poss: i < 5 ? 60 : null,
      gf: 0,
      ga: i % 2 === 0 ? 1 : 0,
      fouls: 5,
      corners: 2,
      shots: 5,
      sot: 1,
    }),
  );
  const res = calcularPadraoConsistente(jogos);
  assert.strictEqual(
    res.principal,
    null,
    "posse com apenas 5 registros não pode vencer com base na janela geral de 10",
  );
}

/* 5. Recorte de mando respeita ladoProximoJogo e exige MIN_AMOSTRA_MANDO */
{
  // 12 jogos: 6 em casa (todos sem derrota) e 6 fora (todos perdidos por 0x1)
  const jogos = Array.from({ length: 12 }, (_, i) =>
    jogo(i, {
      home: i < 6,
      gf: i < 6 ? 2 : 0,
      ga: 1,
      fouls: 6,
    }),
  );

  const comoMandante = calcularPadraoConsistente(jogos, { ladoProximoJogo: "casa" });
  assert.ok(comoMandante.principal);
  assert.strictEqual(comoMandante.principal.id, "unbeaten_home");
  assert.strictEqual(comoMandante.principal.escopo, "casa");
  assert.strictEqual(comoMandante.principal.acertos, 6);
  assert.strictEqual(comoMandante.principal.total, 6);
  assert.strictEqual(comoMandante.principal.porcentagem, 100);

  // Sem ladoProximoJogo = "casa", regra de casa não aparece; como visitante também não
  const comoVisitante = calcularPadraoConsistente(jogos, { ladoProximoJogo: "fora" });
  assert.strictEqual(comoVisitante.principal, null);

  // Só 4 jogos em casa (< MIN_AMOSTRA_MANDO = 5) → não publica regra de mando
  const poucosEmCasa = Array.from({ length: 10 }, (_, i) =>
    jogo(i, {
      home: i < MIN_AMOSTRA_MANDO - 1,
      gf: i < MIN_AMOSTRA_MANDO - 1 ? 2 : 0,
      ga: 1,
      fouls: 4,
    }),
  );
  const resPoucosCasa = calcularPadraoConsistente(poucosEmCasa, { ladoProximoJogo: "casa" });
  assert.strictEqual(resPoucosCasa.principal, null);
}

/* 6. Janela de 20 jogos + ordenação cronológica da série (antigo → recente) */
{
  // Passa 24 jogos embaralhados: os 20 mais recentes têm posse > 50% exceto o MAIS RECENTE (índice 23)
  const jogos = Array.from({ length: 24 }, (_, i) =>
    jogo(i, {
      poss: i === 23 ? 42 : i >= 4 ? 54 : 30, // i=0..3 são os mais antigos (fora da janela de 20)
      gf: 0,
      ga: 1,
      fouls: 5,
    }),
  );
  const embaralhados = [...jogos].reverse();
  const res = calcularPadraoConsistente(embaralhados);
  assert.strictEqual(res.janelaAnalisada, JANELA_PADRAO_MAX);
  assert.ok(res.principal);
  assert.strictEqual(res.principal.id, "poss_gt_50");
  assert.strictEqual(res.principal.acertos, 19);
  assert.strictEqual(res.principal.total, 20);
  assert.strictEqual(res.principal.porcentagem, 95);
  // O mais recente (último item da série cronológica) falhou (0), os 19 anteriores bateram (1)
  assert.strictEqual(res.principal.serie[19], 0);
  assert.strictEqual(res.principal.serie[0], 1);
}

/* 7. TOP 1 DE OURO: com 80%+ disponível, a faixa de reserva nunca aparece */
{
  // 16 jogos: faltas 10+ em 100% (ouro), posse > 50 só em 12/16 = 75% (reserva)
  const jogos = Array.from({ length: 16 }, (_, i) =>
    jogo(i, { fouls: 10, gf: 0, ga: 1, poss: i < 12 ? 54 : 40 }),
  );
  const res = calcularPadraoConsistente(jogos, { teamName: "Palmeiras" });
  assert.strictEqual(res.principal.id, "fouls_10_plus");
  assert.strictEqual(res.principal.nivel, "ouro");
  assert.strictEqual(res.alternativos.length, 0, "produto não publica lista de medianos");
}

/* 8. Sem padrão de 80%: cai para o melhor >= 70% e marca como reserva */
{
  // 10 jogos: 7 de 10 com 12+ faltas = 70% (o único candidato acima do piso).
  // Placar alternado 1-0 / 0-1 para nenhuma regra de resultado chegar a 80%.
  const jogos = Array.from({ length: 10 }, (_, i) =>
    jogo(i, {
      fouls: i < 7 ? 13 : 4,
      gf: i % 2 === 0 ? 1 : 0,
      ga: i % 2 === 0 ? 0 : 1,
      poss: 45,
      corners: 1,
      shots: 5,
      sot: 1,
      passPct: 60,
    }),
  );
  const res = calcularPadraoConsistente(jogos);
  assert.ok(res.principal);
  assert.strictEqual(res.principal.id, "fouls_12_plus");
  assert.strictEqual(res.principal.porcentagem, 70);
  assert.strictEqual(res.principal.nivel, "reserva");
}

/* 9. Nada >= 70%: null (sem card) */
{
  // 10 jogos alternando tudo (metade bate, metade não): nenhuma métrica
  // passa de 50%, então nada chega nem ao piso de 70%.
  const jogos = Array.from({ length: 10 }, (_, i) =>
    jogo(i, {
      fouls: i % 2 ? 4 : 13,
      poss: i % 2 ? 40 : 58,
      corners: i % 2 ? 1 : 6,
      shots: i % 2 ? 4 : 14,
      sot: i % 2 ? 0 : 5,
      passPct: i % 2 ? 60 : 85,
      yellow: i % 2 ? 0 : 1,
      gf: i % 2 ? 0 : 1,
      ga: i % 2 ? 1 : 0,
    }),
  );
  const res = calcularPadraoConsistente(jogos);
  assert.strictEqual(res.principal, null);
}

/* 10. Catálogo novo: posse > 60, impedimentos 3+, defesas 4+, cartões 3+ */
{
  const casos = [
    { over: { poss: 66 }, id: "poss_gt_60" },
    { over: { offsides: 4 }, id: "offsides_3_plus" },
    { over: { saves: 6 }, id: "saves_4_plus" },
    { over: { yellow: 3, red: 0 }, id: "cards_3_plus" },
  ];
  for (const { over, id } of casos) {
    const jogos = Array.from({ length: 12 }, (_, i) => jogo(i, { ...over, gf: 0, ga: 1 }));
    const res = calcularPadraoConsistente(jogos);
    assert.ok(res.principal, `deveria detectar ${id}`);
    assert.strictEqual(res.principal.id, id);
    assert.strictEqual(res.principal.porcentagem, 100);
    assert.strictEqual(res.principal.nivel, "ouro");
  }
}

/* 11. Métrica nova ausente (offsides/saves) não vira 0 nem quebra a conta */
{
  const jogos = Array.from({ length: 10 }, (_, i) => {
    const g = jogo(i, { gf: 0, ga: 1, fouls: 5, poss: 40, corners: 1, shots: 4, sot: 1 });
    delete g.passPct;
    return g;
  });
  const res = calcularPadraoConsistente(jogos);
  assert.strictEqual(res.principal, null, "sem dado de offsides/saves nada é publicado por elas");
}

console.log("padraoConsistente.test.cjs OK");
