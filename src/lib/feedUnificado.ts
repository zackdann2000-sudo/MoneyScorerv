/**
 * FEED UNIFICADO — vitrine única de oportunidades do dia.
 *
 * Junta três motores num só shape (`FeedItem`) e aplica os filtros de produto:
 *   • ValueBet  → OportunidadeValor (EV na odd da Pinnacle)
 *   • Tips Radar → Over de escanteios/cartões que o modelo calculou por partida
 *                  (derivados dos `extras` que o ValueBet já produziu — custo zero)
 *   • Bankers   → picks do ledger com TRUST alto
 *
 * Módulo PURO (sem rede, sem banco): recebe os arrays crus e devolve os itens
 * normalizados, ordenados e filtrados. Toda a conversão de odd é de exibição.
 */

export type FeedOrigem = "valuebet" | "tipsRadar" | "bankers";
export type FeedFiltro = "melhor_do_dia" | "top_confianca" | "top_valor" | "top_score";

export const FILTROS_FEED: { id: FeedFiltro; rotulo: string }[] = [
  { id: "melhor_do_dia", rotulo: "Melhor do Dia" },
  { id: "top_confianca", rotulo: "Top Confiança" },
  { id: "top_valor", rotulo: "Top Valor" },
  { id: "top_score", rotulo: "Top Score" },
];

export type FeedItem = {
  /** id estável da linha (motor + jogo + mercado). */
  id: string;
  origem: FeedOrigem;
  matchId: string;
  /** "Casa x Fora". */
  jogo: string;
  liga: string;
  /** Kickoff ISO (null quando a fonte não deu). */
  hora: string | null;
  rotulo: string;
  linha: number | null;
  /** Probabilidade do modelo (0..1). */
  prob: number | null;
  /** Valor esperado em %. */
  ev: number | null;
  /** Odd decimal (apresentação converte se preciso). */
  odd: number | null;
  /** Nota 0–99 para o filtro Top Score (ver `scoreDeFeed`). */
  score: number | null;
  faixa: string | null;
  /** TRUST 0–10 (só ValueBet/Bankers têm). */
  trust: number | null;
  /** Rota para abrir o jogo. */
  url: string;
};

/** Piso para o filtro "Melhor do Dia". */
export const PISO_MELHOR_DIA = 0.7;
/** TRUST mínimo para "Top Confiança". */
export const TRUST_MIN_CONFIANCA = 8;

/**
 * Nota 0–99 do feed: 70% probabilidade + 30% EV (normalizado em 50%).
 * Transparente — é um ranking de vitrine, não uma probabilidade.
 */
export function scoreDeFeed(prob: number | null, ev: number | null): number | null {
  if (prob == null || !Number.isFinite(prob)) return null;
  const evN = ev == null ? 0 : Math.max(0, Math.min(1, ev / 50));
  return Math.round(99 * Math.min(1, 0.7 * Math.max(0, Math.min(1, prob)) + 0.3 * evN));
}

export function normalizarFiltro(v: string | null | undefined): FeedFiltro {
  return (FILTROS_FEED.find((f) => f.id === v)?.id ?? "melhor_do_dia") as FeedFiltro;
}

/* ----------------------------- normalizadores ----------------------------- */

type OpLike = {
  matchId: string;
  league: string;
  leagueName: string;
  kickoff: string;
  home: { name: string };
  away: { name: string };
  mercado: string;
  rotulo: string;
  linha: number | null;
  probModelo: number;
  evPct: number;
  odd: number;
  faixa: string | null;
  trust: number;
};

/** ValueBet: cada OportunidadeValor vira um item. */
export function deValueBet(ops: OpLike[]): FeedItem[] {
  return (ops ?? []).map((o) => ({
    id: `vb:${o.matchId}:${o.mercado}`,
    origem: "valuebet",
    matchId: o.matchId,
    jogo: `${o.home.name} x ${o.away.name}`,
    liga: o.leagueName,
    hora: o.kickoff ?? null,
    rotulo: o.rotulo,
    linha: o.linha,
    prob: o.probModelo,
    ev: o.evPct,
    odd: o.odd,
    score: scoreDeFeed(o.probModelo, o.evPct),
    faixa: o.faixa,
    trust: o.trust,
    url: `/jogos/${o.matchId}?league=${o.league}`,
  }));
}

type ExtraLike = {
  matchId: string;
  league: string;
  leagueName: string;
  kickoff: string;
  home: { name: string };
  away: { name: string };
  extras?: {
    cards?: { probs: { line: number; over: number }[] };
    corners?: { probs: { line: number; over: number }[] };
  } | null;
};

/**
 * Tips Radar: Over de cartões/escanteios derivado dos `extras` que o motor já
 * calculou por partida. Só linhas com probabilidade ≥ 65% (o piso do produto).
 */
export function deTipsRadar(analisados: ExtraLike[]): FeedItem[] {
  const out: FeedItem[] = [];
  for (const a of analisados ?? []) {
    const grupos: { nome: string; probs: { line: number; over: number }[] }[] = [
      { nome: "Escanteios", probs: a.extras?.corners?.probs ?? [] },
      { nome: "Cartões", probs: a.extras?.cards?.probs ?? [] },
    ];
    for (const g of grupos) {
      for (const p of g.probs) {
        if (!(p.over >= 0.65)) continue;
        out.push({
          id: `tr:${a.matchId}:${g.nome}:${p.line}`,
          origem: "tipsRadar",
          matchId: a.matchId,
          jogo: `${a.home.name} x ${a.away.name}`,
          liga: a.leagueName,
          hora: a.kickoff ?? null,
          rotulo: `${g.nome} Over ${String(p.line).replace(".", ",")}`,
          linha: p.line,
          prob: p.over,
          ev: null,
          odd: null,
          score: scoreDeFeed(p.over, null),
          faixa: null,
          trust: null,
          url: `/jogos/${a.matchId}?league=${a.league}`,
        });
      }
    }
  }
  return out;
}

type BankLike = {
  id: number;
  matchId: string;
  matchDate: string;
  homeName: string;
  awayName: string;
  leagueName: string;
  rotulo: string;
  linha: number | null;
  odd: number | null;
  probModelo: number | null;
  evPct: number | null;
  trust: number | null;
};

/** Bankers: picks do ledger já resolvidas/abertas. */
export function deBankers(picks: BankLike[]): FeedItem[] {
  return (picks ?? []).map((p) => ({
    id: `bk:${p.id}`,
    origem: "bankers",
    matchId: p.matchId,
    jogo: `${p.homeName} x ${p.awayName}`,
    liga: p.leagueName,
    hora: p.matchDate ?? null,
    rotulo: p.rotulo,
    linha: p.linha,
    prob: p.probModelo,
    ev: p.evPct,
    odd: p.odd,
    score: scoreDeFeed(p.probModelo, p.evPct),
    faixa: null,
    trust: p.trust,
    url: `/jogos/${p.matchId}`,
  }));
}

/* -------------------------------- filtros -------------------------------- */

/** Aplica o filtro escolhido e devolve a lista ordenada. */
export function aplicarFiltro(itens: FeedItem[], filtro: FeedFiltro): FeedItem[] {
  const arr = [...(itens ?? [])];
  switch (filtro) {
    case "top_confianca":
      return arr
        .filter((i) => i.trust != null && i.trust >= TRUST_MIN_CONFIANCA)
        .sort((a, b) => (b.trust ?? 0) - (a.trust ?? 0) || (b.prob ?? 0) - (a.prob ?? 0));
    case "top_valor":
      return arr
        .filter((i) => i.ev != null && i.ev > 0)
        .sort((a, b) => (b.ev ?? 0) - (a.ev ?? 0));
    case "top_score":
      return arr
        .filter((i) => i.score != null)
        .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    case "melhor_do_dia":
    default:
      return arr
        .filter((i) => i.prob != null && i.prob >= PISO_MELHOR_DIA && (i.ev == null || i.ev >= 0))
        .sort((a, b) => (b.prob ?? 0) - (a.prob ?? 0) || (b.score ?? 0) - (a.score ?? 0));
  }
}
