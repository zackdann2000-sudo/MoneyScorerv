/**
 * BEST LINE — melhor linha de Over a partir do histórico real de um time.
 *
 * Módulo PURO (sem rede, sem banco, sem Next): recebe as séries já extraídas dos
 * jogos (o `HistGame[]` da ESPN vira números na rota) e devolve a "melhor linha"
 * no estilo PropsBR — a linha de Over mais alta que ainda mantém o MAIOR número
 * de acertos da amostra, a projeção (média) e as taxas H2H · L5 · L10 · L20.
 *
 * Regra de ouro (dados): nunca inventar número. Amostra menor que `MIN_AMOSTRA`
 * sai como `indisponivel: true` com nota "Amostra insuficiente" — a UI mostra o
 * aviso em vez de uma taxa falsa.
 *
 * Convenção de ordem: as séries entram do jogo MAIS RECENTE para o mais antigo
 * (a mesma ordem que `getTeamHistory` devolve). Para o gráfico a função inverte
 * para cronológico (antigo → recente), que é como o usuário lê.
 */

/** Amostra mínima para publicar uma taxa (abaixo disso é "Amostra insuficiente"). */
export const MIN_AMOSTRA = 3;

/** Janela do gráfico de barras (últimos jogos exibidos). */
export const JANELA_GRAFICO = 10;

/** Entradas que identificam uma consulta do card "Melhor Linha". */
export type BestLineChave = {
  matchId: string;
  league: string;
  homeId: string;
  awayId: string;
  mercadoId: string;
  escopo: string;
  /** Contador do botão "Atualizar": força refetch da mesma seleção. */
  gatilho: number;
};

/**
 * Chave que amarra o resultado do card à seleção que o pediu.
 *
 * Inclui TODAS as entradas do fetch — inclusive `league`, `homeId` e `awayId`.
 * Se só o jogo mudar e o mercado ficar igual, a chave muda e o card refaz a
 * consulta em vez de exibir o número do jogo anterior. Fica em `src/lib` (e não
 * no componente) para o teste de regressão poder exercitá-la sem React.
 */
export function chaveBestLine(c: BestLineChave): string {
  return [c.matchId, c.league, c.homeId, c.awayId, c.mercadoId, c.escopo, c.gatilho].join("|");
}

export type TaxaAcerto = {
  acertos: number;
  total: number;
  /** 0..1 — `null` quando indisponível. */
  taxa: number | null;
  indisponivel: boolean;
  /** Texto curto do motivo quando indisponível ("Amostra insuficiente", etc.). */
  nota?: string;
};

/**
 * DvP — o que o ADVERSÁRIO cede na métrica ("Defesas Alvo").
 *
 * `media` é a média por jogo do que os adversários daquele time produziram
 * (ex.: escanteios cedidos). `deltaPct` compara essa média com a projeção do
 * time analisado: positivo = o adversário cede mais do que o time produz
 * (contexto favorável). Sem amostra suficiente → `indisponivel: true`.
 */
export type Dvp = {
  media: number | null;
  amostra: number;
  deltaPct: number | null;
  indisponivel: boolean;
  nota?: string;
};

export type BestLine = {
  /** Média dos últimos 10 jogos com dado. */
  projecao: number | null;
  /** Melhor linha de Over (a maior que mantém o máximo de acertos). */
  linha: number | null;
  /** Acertos na amostra de 10 (os que viram "Bateu x/10"). */
  acertos: number;
  /** Jogos com dado nessa amostra de 10. */
  total: number;
  /** Acertos / total na amostra de 10. */
  taxa: number | null;
  /** Nota 0–99 do pick (transparente — ver `calcularScore`). */
  score: number | null;
  /** Contexto do adversário (Defesas Alvo) para a mesma métrica. */
  dvp: Dvp;
  /** Últimos 10 jogos, cronológico, com acerto/erro para o gráfico. */
  serie: { valor: number; hit: boolean }[];
  taxas: { h2h: TaxaAcerto; l5: TaxaAcerto; l10: TaxaAcerto; l20: TaxaAcerto };
  indisponivel: boolean;
  motivo?: string;
};

/** Linhas candidatas de Over por mercado. Fonte única para rota e UI. */
export const LINHAS_POR_MERCADO: Record<string, number[]> = {
  corners: [2.5, 3.5, 4.5, 5.5, 6.5, 7.5],
  corners_jogo: [6.5, 7.5, 8.5, 9.5, 10.5, 11.5],
  cards: [1.5, 2.5, 3.5, 4.5, 5.5],
  shots: [6.5, 7.5, 8.5, 9.5, 10.5, 11.5, 12.5],
  sot: [1.5, 2.5, 3.5, 4.5],
  saves: [1.5, 2.5, 3.5, 4.5, 5.5],
  offsides: [0.5, 1.5, 2.5, 3.5],
  goals: [0.5, 1.5, 2.5, 3.5],
};

/** Mercados oferecidos no seletor do card (id estável + rótulo curto). */
export const MERCADOS_BEST_LINE: { id: string; rotulo: string; unidade: string }[] = [
  { id: "corners", rotulo: "Escanteios", unidade: "Escanteios" },
  { id: "cards", rotulo: "Cartões", unidade: "Cartões" },
  { id: "shots", rotulo: "Finalizações", unidade: "Finalizações" },
  { id: "sot", rotulo: "Chutes no gol", unidade: "Chutes no gol" },
  { id: "saves", rotulo: "Defesas", unidade: "Defesas" },
  { id: "offsides", rotulo: "Impedimentos", unidade: "Impedimentos" },
  { id: "goals", rotulo: "Gols do time", unidade: "Gols" },
];

/* ----------------------------- helpers ----------------------------- */

const media = (vals: number[]): number | null => {
  const v = vals.filter((x) => Number.isFinite(x));
  if (!v.length) return null;
  return +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(2);
};

const numaLista = (vals: number[], linha: number): number =>
  vals.filter((v) => Number.isFinite(v) && v > linha).length;

/* ----------------------------- núcleo ----------------------------- */

/**
 * Melhor linha de Over.
 *
 * A contagem de acertos é monotônica (linha mais alta nunca acerta mais que uma
 * mais baixa). Então "melhor linha" = a MAIOR linha que ainda atinge o número
 * máximo de acertos da amostra. Isso dá o caso clássico do produto: se toda a
 * série passou de 3.5 e de 4.5 mas não de 5.5, a melhor linha é 4.5 (10/10).
 *
 * Devolve `null` quando não há valor utilizável.
 */
export function melhorLinhaOver(
  valores: number[],
  linhas: number[],
): { linha: number; acertos: number; total: number } | null {
  const vals = valores.filter((v) => Number.isFinite(v));
  if (!vals.length || !linhas.length) return null;

  let melhor: { linha: number; acertos: number; total: number } | null = null;
  for (const linha of [...linhas].sort((a, b) => a - b)) {
    const acertos = numaLista(vals, linha);
    if (!melhor || acertos > melhor.acertos || (acertos === melhor.acertos && linha > melhor.linha)) {
      melhor = { linha, acertos, total: vals.length };
    }
  }
  return melhor;
}

/**
 * Taxa de "Over linha" nos últimos N jogos (mais recentes primeiro).
 *
 * `serie` já vem do mais recente para o mais antigo; aqui só cortamos a cauda de
 * `n` jogos. Menos de `MIN_AMOSTRA` com dado → indisponível (sem invenção).
 */
export function taxaAoMenos(serie: number[], linha: number, n: number): TaxaAcerto {
  const vals = serie.slice(0, Math.max(0, n)).filter((v) => Number.isFinite(v));
  const total = vals.length;
  if (total < MIN_AMOSTRA) {
    return { acertos: 0, total, taxa: null, indisponivel: true, nota: "Amostra insuficiente" };
  }
  const acertos = numaLista(vals, linha);
  return { acertos, total, taxa: acertos / total, indisponivel: false };
}

/**
 * Nota 0–99 do pick (teto 99 por convenção do produto).
 *
 *   Score = round( 99 · C · (0.70·T + 0.30·M) )
 *
 * - `T` = taxa de acerto na amostra L10 (0..1).
 * - `M` = margem normalizada `(projecao − linha) / max(linha, 0.5)`, limitada a [0,1].
 * - `C` = fator de amostra `0.75 + 0.25·clamp(total/10, 0, 1)`: amostra curta só
 *         reduz a nota (10 jogos = 1,00 · 5 = 0,875 · 3 = 0,825), nunca infla.
 *
 * Transparente de propósito: não é probabilidade. `null` quando falta base.
 */
export function calcularScore(
  taxa: number | null,
  projecao: number | null,
  linha: number | null,
  total = 10,
): number | null {
  if (taxa == null || projecao == null || linha == null) return null;
  const margem = Math.max(0, Math.min(1, (projecao - linha) / Math.max(linha, 0.5)));
  const c = 0.75 + 0.25 * Math.max(0, Math.min(1, total / 10));
  return Math.round(99 * c * (0.7 * taxa + 0.3 * margem));
}

/**
 * DvP (o que o adversário cede na métrica) a partir da série de valores cedidos.
 *
 * Média por jogo; `deltaPct` vs a projeção do time analisado. Menos de
 * `MIN_AMOSTRA` jogos com dado → indisponível (nunca inventa).
 */
export function calcularDvp(serieCedido: number[], projecao: number | null): Dvp {
  const vals = serieCedido.filter((v) => Number.isFinite(v));
  if (vals.length < MIN_AMOSTRA) {
    return { media: null, amostra: vals.length, deltaPct: null, indisponivel: true, nota: "Amostra insuficiente" };
  }
  const m = vals.reduce((s, v) => s + v, 0) / vals.length;
  const deltaPct = projecao != null && projecao > 0 ? +(((m - projecao) / projecao) * 100).toFixed(1) : null;
  return { media: +m.toFixed(2), amostra: vals.length, deltaPct, indisponivel: false };
}

/* --------------------------- orquestração --------------------------- */

export type BestLineOpts = {
  /** Valores do time analisado, mais recente primeiro (até 20). */
  serie: number[];
  /** Valores dos confrontos diretos (mesma métrica), mais recente primeiro. */
  h2h: number[];
  /** Série do que o adversário CEDE na métrica (Defesas Alvo), mais recente primeiro. Opcional. */
  dvpSerie?: number[];
  /** Linhas candidatas do mercado (ver `LINHAS_POR_MERCADO`). */
  linhas: number[];
  /** Rótulo do adversário/contexto (ex.: "vs COR · Casa"). */
  matchup: string;
};

/**
 * Calcula o Best Line completo para um confronto e mercado.
 *
 * - `projecao` = média dos últimos 10 com dado.
 * - `linha`    = melhor Over da amostra de 10.
 * - `taxas`    = H2H, L5, L10, L20 sempre sobre a linha escolhida.
 * - `serie`    = últimos 10 em ordem cronológica para o gráfico.
 */
export function calcularMelhorLinha(opts: BestLineOpts): BestLine {
  const serie = opts.serie.filter((v) => Number.isFinite(v));
  const h2h = opts.h2h.filter((v) => Number.isFinite(v));
  const dvpSerie = (opts.dvpSerie ?? []).filter((v) => Number.isFinite(v));

  if (!serie.length) {
    const vazia = (nota: string): TaxaAcerto => ({ acertos: 0, total: 0, taxa: null, indisponivel: true, nota });
    return {
      projecao: null, linha: null, acertos: 0, total: 0, taxa: null, score: null, serie: [],
      dvp: { media: null, amostra: 0, deltaPct: null, indisponivel: true, nota: "Sem dados" },
      taxas: { h2h: vazia("Sem dados"), l5: vazia("Sem dados"), l10: vazia("Sem dados"), l20: vazia("Sem dados") },
      indisponivel: true, motivo: "Sem histórico desta métrica para o time.",
    };
  }

  const ultimos10 = serie.slice(0, JANELA_GRAFICO);
  const projecao = media(ultimos10);
  const melhor = melhorLinhaOver(ultimos10, opts.linhas);

  if (!melhor) {
    return {
      projecao, linha: null, acertos: 0, total: ultimos10.length, taxa: null, score: null, serie: [],
      dvp: calcularDvp(dvpSerie, projecao),
      taxas: {
        h2h: taxaAoMenos(h2h, 0.5, h2h.length),
        l5: taxaAoMenos(serie, 0.5, 5),
        l10: taxaAoMenos(serie, 0.5, 10),
        l20: taxaAoMenos(serie, 0.5, 20),
      },
      indisponivel: true, motivo: "Linhas candidatas não definidas para este mercado.",
    };
  }

  const { linha, acertos, total } = melhor;
  const taxa = total > 0 ? acertos / total : null;
  const score = calcularScore(taxa, projecao, linha, total);

  /* Gráfico: últimos 10 em ordem cronológica (mais antigo → mais recente). */
  const serieChart = [...ultimos10].reverse().map((valor) => ({ valor, hit: valor > linha }));

  return {
    projecao,
    linha,
    acertos,
    total,
    taxa,
    score,
    serie: serieChart,
    dvp: calcularDvp(dvpSerie, projecao),
    taxas: {
      h2h: taxaAoMenos(h2h, linha, h2h.length),
      l5: taxaAoMenos(serie, linha, 5),
      l10: taxaAoMenos(serie, linha, 10),
      l20: taxaAoMenos(serie, linha, 20),
    },
    indisponivel: false,
  };
}
