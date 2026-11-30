const assert = require("assert");
const {
  MERCADOS_SEO,
  JANELAS_SEO,
  PREFIXO_MERCADO,
  PISO_JOGOS_MERCADO,
  PISO_LIGAS_MERCADO,
  mercadoPorSlug,
  janelaPorSlug,
  caminhoIndice,
  caminhoMercado,
  dataDaJanela,
  diaMes,
  passaPorta,
  tituloMercado,
  descricaoMercado,
  h1Mercado,
  ancoraMercado,
  mercadoAtivo,
  mercadosAtivos,
  mercadoPublicadoPorSlug,
  limitesDoDia,
  rotuloSelecao,
  selecaoOposta,
} = require("./seoMercados.js");

/* ============================================================
   Catálogo — o que a página promete
   ============================================================ */

/* Fase 1: só o que `hub_prediction` já grava (1X2, BTTS, Over/Under, DoubleChance). */
assert.strictEqual(MERCADOS_SEO.length, 7, "fase 1 tem 7 mercados");

const slugs = MERCADOS_SEO.map((m) => m.slug);
assert.deepStrictEqual(
  slugs,
  ["melhores-dicas", "1x2", "dupla-chance", "ambas-marcam", "menos-mais-1-5", "menos-mais-2-5", "menos-mais-3-5"],
  "ordem e slugs são contrato de URL",
);
assert.strictEqual(new Set(slugs).size, slugs.length, "slug repetido quebra rota estática");
for (const s of slugs) {
  assert.ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s), `slug fora do padrão kebab-case: ${s}`);
  assert.ok(!/[áàâãéêíóôõúç]/.test(s), `slug com acento atrapalha colar link: ${s}`);
}

for (const m of MERCADOS_SEO) {
  // rótulo é curto por natureza: só não pode ser vazio nem virar parágrafo
  for (const campo of ["rotulo", "rotuloCurto"]) {
    assert.ok(
      typeof m[campo] === "string" && m[campo].trim().length >= 3 && m[campo].length <= 48,
      `${m.slug}: campo ${campo} fora da faixa de rótulo`,
    );
  }
  // texto de verdade: metodologia e limite não podem ser frase de efeito
  for (const campo of ["metodologia", "limite"]) {
    assert.ok(
      typeof m[campo] === "string" && m[campo].trim().length >= 120,
      `${m.slug}: campo ${campo} curto demais para ser conteúdo (${String(m[campo]).length})`,
    );
  }
  assert.ok(m.termos.length >= 3, `${m.slug}: precisa do termo principal + variações`);
  assert.ok(m.termos.every((t) => t.trim().length > 0), `${m.slug}: termo vazio`);
  assert.ok(typeof m.piso === "number" && m.piso >= 0 && m.piso <= 100, `${m.slug}: piso fora de 0..100`);

  // FAQ: 3 perguntas reais, resposta que explica (não "sim/não" seco)
  assert.strictEqual(m.faq.length, 3, `${m.slug}: 3 perguntas por página`);
  const perguntas = new Set();
  for (const f of m.faq) {
    assert.ok(f.pergunta.trim().endsWith("?"), `${m.slug}: pergunta sem "?": ${f.pergunta}`);
    assert.ok(f.resposta.trim().length >= 60, `${m.slug}: resposta rasa demais: ${f.pergunta}`);
    assert.ok(!perguntas.has(f.pergunta), `${m.slug}: pergunta duplicada`);
    perguntas.add(f.pergunta);
  }
}

/* Anti thin content: metodologia e limite NÃO podem ser o mesmo texto trocando
   o nome do mercado — o Google lê isso como página gerada em série. */
const metodologias = MERCADOS_SEO.map((m) => m.metodologia);
const limites = MERCADOS_SEO.map((m) => m.limite);
assert.strictEqual(new Set(metodologias).size, metodologias.length, "metodologia repetida entre mercados");
assert.strictEqual(new Set(limites).size, limites.length, "limite repetido entre mercados");

/* ============================================================
   Seletor — precisa casar com o que o banco grava
   ============================================================ */

const REGEX_LINHA = /^(Over|Under)\s+(\d+(?:\.\d+)?)$/; // mesma régua de settl e.ts

for (const m of MERCADOS_SEO) {
  const s = m.seletor;
  if (s.tipo === "valor") continue;
  if (s.tipo === "maior") {
    assert.ok(
      s.mercado === "1X2" || s.mercado === "DoubleChance",
      `${m.slug}: mercado "maior" só existe para 1X2/DoubleChance`,
    );
    continue;
  }
  // tipo "fixo": a seleção tem de ser exatamente o que `hub_prediction` grava
  if (s.mercado === "BTTS") {
    assert.ok(
      s.selecao === "Yes" || s.selecao === "No",
      `${m.slug}: BTTS é gravado como Yes/No, não "${s.selecao}"`,
    );
  } else {
    const casou = s.selecao.match(REGEX_LINHA);
    assert.ok(casou, `${m.slug}: seleção de gols fora do formato "Over 2.5"`);
    assert.strictEqual(
      Number(casou[2]),
      s.linha,
      `${m.slug}: linha do seletor (${s.linha}) diverge do texto da seleção (${s.selecao})`,
    );
  }
}

/* O slug carrega a linha e o seletor também: os dois não podem divergir. */
for (const m of MERCADOS_SEO) {
  const noSlug = m.slug.match(/menos-mais-(\d)-(\d)/);
  if (!noSlug) continue;
  const doSlug = Number(`${noSlug[1]}.${noSlug[2]}`);
  assert.strictEqual(m.seletor.linha, doSlug, `${m.slug}: slug e seletor apontam linhas diferentes`);
}

/* As 5 linhas/famílias de resultado não podem repetir o mesmo seletor. */
const chaves = MERCADOS_SEO.map((m) =>
  m.seletor.tipo === "fixo" ? `${m.seletor.mercado}|${m.seletor.selecao}` : `${m.seletor.tipo}|${m.seletor.mercado ?? ""}`,
);
assert.strictEqual(new Set(chaves).size, chaves.length, "dois mercados lendo a mesma seleção = páginas clones");

/* ============================================================
   Resolução por slug (a rota depende disso)
   ============================================================ */

assert.strictEqual(mercadoPorSlug("ambas-marcam").slug, "ambas-marcam");
assert.strictEqual(mercadoPorSlug("  AMBAS-MARCAM  ").slug, "ambas-marcam", "URL com caixa/espaço resolve");
assert.strictEqual(mercadoPorSlug("mercado-que-nao-existe"), undefined);
assert.strictEqual(mercadoPorSlug(""), undefined);
assert.strictEqual(mercadoPorSlug(null), undefined);

/* ============================================================
   Janelas e URLs
   ============================================================ */

assert.strictEqual(JANELAS_SEO.length, 3);
assert.deepStrictEqual(
  JANELAS_SEO.map((j) => j.slug),
  ["hoje", "amanha", "ontem"],
);
const ontem = janelaPorSlug("ontem");
assert.strictEqual(ontem.offsetDias, -1);
assert.strictEqual(ontem.mostraResultado, true, "a página de ontem mostra green/red");
assert.strictEqual(janelaPorSlug("hoje").mostraResultado, false);
assert.strictEqual(janelaPorSlug("depois-de-amanha"), undefined);

const mercadoBtts = mercadoPorSlug("ambas-marcam");
assert.strictEqual(caminhoIndice(janelaPorSlug("hoje")), `${PREFIXO_MERCADO}-hoje`);
assert.strictEqual(caminhoMercado(janelaPorSlug("hoje"), mercadoBtts), "/palpite-futebol-hoje/ambas-marcam");
assert.strictEqual(caminhoMercado(ontem, mercadoBtts), "/palpite-futebol-ontem/ambas-marcam");
for (const j of JANELAS_SEO) {
  for (const m of MERCADOS_SEO) {
    const c = caminhoMercado(j, m);
    assert.ok(c.startsWith("/") && !c.includes("//"), `caminho inválido: ${c}`);
    assert.ok(!c.endsWith("/"), `caminho com barra final: ${c}`);
    // a rota de liga NÃO pode colidir com o prefixo das páginas de mercado
    assert.ok(!c.startsWith("/palpites/"), "colisão com /palpites/[liga]");
  }
}

/* Fuso: 02:00 UTC de 01/12 é 23:00 BRT de 30/11 — "hoje" tem de ser 30/11. */
const viradaDeDia = new Date("2026-12-01T02:00:00.000Z");
assert.strictEqual(dataDaJanela(janelaPorSlug("hoje"), viradaDeDia), "2026-11-30");
assert.strictEqual(dataDaJanela(janelaPorSlug("amanha"), viradaDeDia), "2026-12-01");
assert.strictEqual(dataDaJanela(janelaPorSlug("ontem"), viradaDeDia), "2026-11-29");
/* Virada de mês e de ano */
const anoNovo = new Date("2027-01-01T15:00:00.000Z");
assert.strictEqual(dataDaJanela(janelaPorSlug("ontem"), anoNovo), "2026-12-31");
assert.strictEqual(diaMes("2026-11-30"), "30/11");
assert.strictEqual(diaMes("2026-01-05"), "05/01");
assert.strictEqual(diaMes("lixo"), "");

/* ============================================================
   Porta de indexação
   ============================================================ */

let porta = passaPorta({ jogos: PISO_JOGOS_MERCADO, ligas: PISO_LIGAS_MERCADO });
assert.strictEqual(porta.indexavel, true, "no piso exato já indexa");
assert.deepStrictEqual(porta.motivos, []);

porta = passaPorta({ jogos: PISO_JOGOS_MERCADO - 1, ligas: PISO_LIGAS_MERCADO });
assert.strictEqual(porta.indexavel, false);
assert.ok(/base curta/.test(porta.motivos[0]), "motivo da base curta citado");

porta = passaPorta({ jogos: PISO_JOGOS_MERCADO, ligas: PISO_LIGAS_MERCADO - 1 });
assert.strictEqual(porta.indexavel, false);
assert.ok(/poucas ligas/.test(porta.motivos[0]), "motivo da diversidade citado");

/* Os dois motivos se acumulam (a UI mostra a lista inteira). */
porta = passaPorta({ jogos: 2, ligas: 1 });
assert.strictEqual(porta.motivos.length, 2);

/* Análise degenerada derruba a indexação mesmo com base cheia. */
porta = passaPorta({
  jogos: 10,
  ligas: 5,
  assinaturas: ["favorito claro, jogo aberto", "favorito claro, jogo aberto"],
});
assert.strictEqual(porta.indexavel, false);
assert.ok(/repetidas/.test(porta.motivos[0]), "análise repetida barra a indexação");

/* Assinaturas distintas não atrapalham. */
porta = passaPorta({ jogos: 10, ligas: 5, assinaturas: ["a", "b", "c"] });
assert.strictEqual(porta.indexavel, true);

/* ============================================================
   Textos — únicos por mercado, com data quando ela existe
   ============================================================ */

const titulos = MERCADOS_SEO.map((m) => tituloMercado(m, janelaPorSlug("hoje")));
assert.strictEqual(new Set(titulos).size, titulos.length, "dois mercados com o mesmo title = canibalização");

const h1s = MERCADOS_SEO.map((m) => h1Mercado(m, janelaPorSlug("hoje")));
assert.strictEqual(new Set(h1s).size, h1s.length, "H1 repetido entre páginas");

const ancoras = MERCADOS_SEO.map(ancoraMercado);
assert.strictEqual(new Set(ancoras).size, ancoras.length, "âncora repetida no link interno");

/* Title com data e sem data; a data aparece entre parênteses. */
const tituloHoje = tituloMercado(mercadoBtts, janelaPorSlug("hoje"), "2026-11-30");
assert.ok(tituloHoje.includes("(30/11)"), "title cita a data");
assert.ok(/ambas marcam/i.test(tituloHoje), "title cita o mercado");
const tituloOntem = tituloMercado(mercadoBtts, ontem);
assert.ok(/ontem/.test(tituloOntem), "title cita a janela");

/* Description: ≤300, cita o mercado e o limite (transparência), e usa cobertura. */
for (const m of MERCADOS_SEO) {
  const d = descricaoMercado(m, janelaPorSlug("hoje"), { jogos: 9, ligas: 4 });
  assert.ok(d.length <= 300, `${m.slug}: description longa demais (${d.length})`);
  assert.ok(d.includes("9 jogos"), `${m.slug}: description não cita a cobertura`);
  assert.ok(d.length > 120, `${m.slug}: description curta demais para ranquear`);
}
const semCobertura = descricaoMercado(mercadoBtts, janelaPorSlug("hoje"));
assert.ok(!/\d+ jogos/.test(semCobertura), "sem cobertura não inventa número de jogos");

/* ============================================================
   Mercados publicados (ativo) — a rota só existe para quem tem dado
   ============================================================ */

assert.strictEqual(mercadosAtivos().length, 6, "6 mercados ativos na fase 1");
assert.strictEqual(mercadoAtivo(mercadoPorSlug("melhores-dicas")), false, "dicas desligada até o backfill de odds");
assert.strictEqual(mercadoPublicadoPorSlug("melhores-dicas"), undefined, "slug desligado não gera rota");
assert.ok(mercadoPublicadoPorSlug("1x2"), "mercado com dado continua publicado");
assert.ok(mercadosAtivos().every((m) => m.slug !== "melhores-dicas"));

/* ============================================================
   Fuso do dia e rótulos públicos
   ============================================================ */

const lim = limitesDoDia("2026-11-30");
assert.ok(lim, "data válida gera limites");
assert.strictEqual(lim.de.toISOString(), "2026-11-30T03:00:00.000Z", "00:00 BRT = 03:00 UTC");
assert.strictEqual(lim.ate.getTime() - lim.de.getTime(), 86400000, "janela de exatamente 24h");
assert.strictEqual(limitesDoDia("30/11/2026"), null, "formato errado não vira consulta aberta");

assert.strictEqual(rotuloSelecao("Home"), "Casa");
assert.strictEqual(rotuloSelecao("Over 2.5"), "Mais de 2.5");
assert.strictEqual(rotuloSelecao("Under 3.5"), "Menos de 3.5");
assert.strictEqual(rotuloSelecao("Yes"), "Ambas marcam");
assert.strictEqual(rotuloSelecao("HomeOrDraw"), "Casa ou Empate");
assert.strictEqual(selecaoOposta("Over 2.5"), "Under 2.5", "complemento mantém a linha");
assert.strictEqual(selecaoOposta("Yes"), "No");
assert.strictEqual(selecaoOposta("Home"), null, "1X2 não tem contrário único");

console.log("seoMercados: ok — 7 mercados, 3 janelas, porta e textos validados");
