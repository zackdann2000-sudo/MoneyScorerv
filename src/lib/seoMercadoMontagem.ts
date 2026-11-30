/**
 * Montagem das linhas de uma página de mercado — módulo PURO.
 *
 * Recebe um retrato do banco já carregado (`DiaSnapshot`) e devolve o que a
 * página mostra: jogos ordenados, cobertura, porta de indexação e o Green/Red
 * de ontem. Sem Postgres, sem rede: é o que permite testar a regra de exibição
 * (piso, ordenação, resultado, complemento) sem subir banco.
 *
 * A separação importa:
 *  • `seoMercadoDados.ts` faz a LEITURA (uma passada de queries por dia);
 *  • este arquivo decide o que aparece e se a página pode ser indexada.
 */
import { resolveSelection, resultadoPublico, type ResultadoPublico } from "./hub/resolver";
import {
  mercadosAtivos,
  passaPorta,
  rotuloSelecao,
  selecaoOposta,
  type CoberturaMercado,
  type JanelaSeo,
  type MercadoSeo,
  type PortaMercado,
} from "./seoMercados";

/** Quantos jogos uma página lista. Mais que isso não cabe no celular nem ajuda o leitor. */
export const LIMITE_JOGOS = 20;

export type FixtureSnap = {
  id: number;
  inicio: Date;
  liveState: string;
  isPostponed: boolean;
  /** Placar FINAL — `0` não significa "nada", significa jogo não sincronizado ainda. */
  homeScoreFt: number;
  awayScoreFt: number;
  ligaId: number;
  liga: string;
  /** `hub_league.slug` — ponte para `/palpites/{liga}` quando existe. */
  ligaSlug: string | null;
  pais: string | null;
  casa: string;
  fora: string;
  logoCasa: string | null;
  logoFora: string | null;
};

export type AnaliseSnap = {
  id: number;
  fixtureId: number;
  /** Resumo da análise — a assinatura usada para detectar análise degenerada. */
  summary: unknown;
  createdAt: Date;
};

export type PredicaoSnap = {
  analysisId: number;
  market: string;
  selection: string;
  /** 0..1, como o motor grava. */
  probability: number;
};

export type ValorSnap = {
  analysisId: number;
  market: string;
  selection: string;
  probability: number;
  odds: number;
  value: number;
};

export type DiaSnapshot = {
  /** YYYY-MM-DD da janela. */
  data: string;
  fixtures: FixtureSnap[];
  analises: AnaliseSnap[];
  predicoes: PredicaoSnap[];
  valores: ValorSnap[];
};

export type JogoMercado = {
  fixtureId: number;
  inicio: string;
  liga: string;
  /** Slug da liga no hub; o componente só linka se houver página em `/palpites`. */
  ligaSlug: string | null;
  pais: string | null;
  casa: string;
  fora: string;
  logoCasa: string | null;
  logoFora: string | null;
  placar: string | null;
  /** Seleção mostrada, em português ("Casa", "Mais de 2.5", "Ambas marcam"). */
  sel: string;
  /** Chave crua da seleção, para o selo de resultado achar a linha certa. */
  selChave: string;
  /** Mercado cru (`1X2`, `BTTS`, `Over/Under`, `DoubleChance`). */
  mercadoChave: string;
  /** 0..100 com uma casa. */
  prob: number;
  /** Complemento em mercados de duas vias (Under / não ambas). `null` em 1X2. */
  probOposta: number | null;
  odd: number | null;
  /** EV em % — só existe quando há odd. */
  ev: number | null;
  /** Green/Red real: só nas janelas encerradas com jogo finalizado. */
  resultado: ResultadoPublico | null;
};

export type MercadoDados = {
  mercado: MercadoSeo;
  janela: JanelaSeo;
  data: string;
  jogos: JogoMercado[];
  cobertura: CoberturaMercado;
  porta: PortaMercado;
  /** ISO da análise mais recente usada. Alimenta o `lastModified` do sitemap. */
  atualizadoEm: string | null;
  /** Ligas presentes, para o bloco de links internos. */
  ligas: Array<{ nome: string; slug: string | null }>;
};

export type ItemIndice = {
  mercado: MercadoSeo;
  jogos: number;
  ligas: number;
  indexavel: boolean;
  motivos: string[];
  /** ISO da análise mais recente do mercado — vira `lastModified` no sitemap. */
  atualizadoEm: string | null;
};

export type IndiceDados = {
  janela: JanelaSeo;
  data: string;
  itens: ItemIndice[];
  totalJogos: number;
  atualizadoEm: string | null;
};

const pct = (v: number): number => Math.round(v * 1000) / 10;

/** Teto defensivo: probabilidade fora de 0..1 na fonte não vira 140% na tela. */
const probValida = (v: number): number | null =>
  Number.isFinite(v) && v > 0 && v <= 1 ? pct(v) : null;

type Contexto = {
  analisePorFixture: Map<number, AnaliseSnap>;
  predicoesPorAnalise: Map<number, PredicaoSnap[]>;
  valorPorAnalise: Map<number, ValorSnap>;
};

function indexar(dia: DiaSnapshot): Contexto {
  const analisePorFixture = new Map<number, AnaliseSnap>();
  for (const a of dia.analises) analisePorFixture.set(a.fixtureId, a);

  const predicoesPorAnalise = new Map<number, PredicaoSnap[]>();
  for (const p of dia.predicoes) {
    const lista = predicoesPorAnalise.get(p.analysisId);
    if (lista) lista.push(p);
    else predicoesPorAnalise.set(p.analysisId, [p]);
  }

  const valorPorAnalise = new Map<number, ValorSnap>();
  for (const v of dia.valores) valorPorAnalise.set(v.analysisId, v);

  return { analisePorFixture, predicoesPorAnalise, valorPorAnalise };
}

/**
 * Resultado de um jogo, ou `null` quando não dá para afirmar.
 *
 * Só existe resultado quando: a janela é de auditoria, o jogo está `FT`, não foi
 * adiado e o placar final foi sincronizado. É o portão que impede `0-0` de
 * virar "acertou" em jogo que ainda vai acontecer.
 */
function resultadoDe(
  janela: JanelaSeo,
  fx: FixtureSnap,
  mercadoChave: string,
  selChave: string,
): ResultadoPublico | null {
  if (!janela.mostraResultado) return null;
  if (fx.liveState !== "FT" || fx.isPostponed) return null;
  const outcome = resolveSelection(mercadoChave, selChave, fx.homeScoreFt, fx.awayScoreFt);
  return resultadoPublico(outcome);
}

/** Linha do jogo segundo o seletor do mercado. `null` = jogo não entra. */
function linhaDe(
  janela: JanelaSeo,
  mercado: MercadoSeo,
  fx: FixtureSnap,
  ctx: Contexto,
): JogoMercado | null {
  const analise = ctx.analisePorFixture.get(fx.id);
  if (!analise) return null;

  const base = {
    fixtureId: fx.id,
    inicio: fx.inicio.toISOString(),
    liga: fx.liga,
    ligaSlug: fx.ligaSlug,
    pais: fx.pais,
    casa: fx.casa,
    fora: fx.fora,
    logoCasa: fx.logoCasa,
    logoFora: fx.logoFora,
    placar: janela.mostraResultado && fx.liveState === "FT" ? `${fx.homeScoreFt}-${fx.awayScoreFt}` : null,
  };

  const seletor = mercado.seletor;

  /* ---------------------------------------------- value bet gravada */
  if (seletor.tipo === "valor") {
    const valor = ctx.valorPorAnalise.get(analise.id);
    if (!valor) return null;
    const prob = probValida(valor.probability);
    if (prob == null || prob < mercado.piso) return null;
    /* Sem odd não existe EV — e sem EV não existe "melhor dica". */
    if (!(valor.odds > 1)) return null;
    return {
      ...base,
      sel: rotuloSelecao(valor.selection),
      selChave: valor.selection,
      mercadoChave: valor.market,
      prob,
      probOposta: null,
      odd: valor.odds,
      ev: Math.round(valor.value * 1000) / 10,
      resultado: resultadoDe(janela, fx, valor.market, valor.selection),
    };
  }

  const predicoes = ctx.predicoesPorAnalise.get(analise.id) ?? [];

  /* ---------------------------------------------- maior do mercado (1X2 / DC) */
  if (seletor.tipo === "maior") {
    const candidatas = predicoes
      .filter((p) => p.market === seletor.mercado)
      .map((p) => ({ p, prob: probValida(p.probability) }))
      .filter((c): c is { p: PredicaoSnap; prob: number } => c.prob != null);
    if (!candidatas.length) return null;
    const melhor = candidatas.reduce((a, b) => (b.prob > a.prob ? b : a));
    if (melhor.prob < mercado.piso) return null;
    return {
      ...base,
      sel: rotuloSelecao(melhor.p.selection),
      selChave: melhor.p.selection,
      mercadoChave: seletor.mercado,
      prob: melhor.prob,
      probOposta: null,
      odd: null,
      ev: null,
      resultado: resultadoDe(janela, fx, seletor.mercado, melhor.p.selection),
    };
  }

  /* ---------------------------------------------- seleção fixa (BTTS / linha) */
  const alvo = predicoes.find((p) => p.market === seletor.mercado && p.selection === seletor.selecao);
  if (!alvo) return null;
  const prob = probValida(alvo.probability);
  if (prob == null || prob < mercado.piso) return null;

  const oposta = selecaoOposta(seletor.selecao);
  const linhaOposta = oposta
    ? predicoes.find((p) => p.market === seletor.mercado && p.selection === oposta)
    : undefined;

  return {
    ...base,
    sel: rotuloSelecao(seletor.selecao),
    selChave: seletor.selecao,
    mercadoChave: seletor.mercado,
    prob,
    probOposta: linhaOposta ? probValida(linhaOposta.probability) : null,
    odd: null,
    ev: null,
    resultado: resultadoDe(janela, fx, seletor.mercado, seletor.selecao),
  };
}

/** Ordena: valor por EV, o resto por probabilidade; empate pelo horário. */
function ordenar(jogos: JogoMercado[], mercado: MercadoSeo): JogoMercado[] {
  return [...jogos].sort((a, b) => {
    if (mercado.familia === "valor") {
      const ea = a.ev ?? -Infinity;
      const eb = b.ev ?? -Infinity;
      if (eb !== ea) return eb - ea;
    }
    if (b.prob !== a.prob) return b.prob - a.prob;
    return a.inicio.localeCompare(b.inicio);
  });
}

/**
 * Monta uma página de mercado a partir do retrato do dia.
 *
 * `ontem` filtra para jogos `FT`: a página existe para auditar resultado, e jogo
 * sem placar final não tem o que auditar.
 */
export function montarMercado(
  dia: DiaSnapshot,
  janela: JanelaSeo,
  mercado: MercadoSeo,
  opts: { limite?: number } = {},
): MercadoDados {
  const ctx = indexar(dia);
  const candidatos = janela.mostraResultado
    ? dia.fixtures.filter((f) => f.liveState === "FT")
    : dia.fixtures;

  const linhas: JogoMercado[] = [];
  for (const fx of candidatos) {
    const linha = linhaDe(janela, mercado, fx, ctx);
    if (linha) linhas.push(linha);
  }

  const jogos = ordenar(linhas, mercado).slice(0, opts.limite ?? LIMITE_JOGOS);

  const usadas = new Set(jogos.map((j) => j.fixtureId));
  const analisesUsadas = dia.analises.filter((a) => usadas.has(a.fixtureId));

  const cobertura: CoberturaMercado = {
    jogos: jogos.length,
    ligas: new Set(jogos.map((j) => j.liga)).size,
    assinaturas: analisesUsadas.map((a) => JSON.stringify(a.summary ?? null)),
  };

  const ligas = [...new Map(jogos.map((j) => [j.liga, j])).entries()]
    .map(([nome, j]) => ({ nome, slug: j.ligaSlug }))
    .sort((a, b) => a.nome.localeCompare(b.nome));

  const atualizadoEm = analisesUsadas.length
    ? new Date(Math.max(...analisesUsadas.map((a) => a.createdAt.getTime()))).toISOString()
    : null;

  return {
    mercado,
    janela,
    data: dia.data,
    jogos,
    cobertura,
    porta: passaPorta(cobertura),
    atualizadoEm,
    ligas,
  };
}

/** Índice de mercados de uma janela (cards com cobertura e porta). */
export function montarIndice(dia: DiaSnapshot, janela: JanelaSeo): IndiceDados {
  /* Só mercado publicado: catálogo tem 7, rotas têm 6 enquanto
     `melhores-dicas` não tiver value bet gravada. */
  const completos = mercadosAtivos().map((mercado) => montarMercado(dia, janela, mercado));
  const itens: ItemIndice[] = completos.map((d) => ({
    mercado: d.mercado,
    jogos: d.cobertura.jogos,
    ligas: d.cobertura.ligas,
    indexavel: d.porta.indexavel,
    motivos: d.porta.motivos,
    atualizadoEm: d.atualizadoEm,
  }));

  const atualizados = completos.map((d) => d.atualizadoEm).filter((v): v is string => !!v);

  return {
    janela,
    data: dia.data,
    itens,
    totalJogos: dia.fixtures.length,
    atualizadoEm: atualizados.length ? atualizados.sort().at(-1)! : null,
  };
}
