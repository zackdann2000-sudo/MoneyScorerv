/**
 * Card "Mercados esperados" — montagem PURA das 8 linhas exibidas no raio-x.
 *
 * A ideia é a mesma do card de previsão do concorrente: mostrar, num só bloco,
 * os mercados que o modelo cobre com número — e nada além disso. Aqui a regra
 * de ouro continua valendo: sem base, a linha sai com `prob: null` e a UI diz
 * "sem dados" em vez de inventar porcentagem.
 *
 * Fontes:
 *   • 1X2, Under 2.5 → `vereditar()` (forma 70% + H2H 30%, já com o Fator de
 *     Ajuste do Adversário);
 *   • Over 1.5, Over 2.5, BTTS, escanteios 8.5+ → `mercadosDoJogo()` (Poisson
 *     sobre os últimos 10 jogos reais).
 *
 * Odd: SEMPRE a âncora da Pinnacle. Quando não há cotação, `odd` fica `null` e
 * não existe EV — o card não usa odd de casa menor para "fechar a conta".
 *
 * Módulo puro: sem I/O, sem rede, sem banco.
 */
import { evPct, type MercadoProb } from "./mercadosPoisson";

/** Subconjunto do veredito que o card usa. */
export type ProbsCard = {
  home: number;
  draw: number;
  away: number;
  over25: number;
  under25: number;
  btts: number;
};

export type GrupoCard = "1x2" | "gols" | "gols_1t" | "escanteios";

export type MercadoEsperado = {
  /** chave estável (mesma dos mercados/odds quando existir) */
  id: string;
  rotulo: string;
  grupo: GrupoCard;
  /** 0..1 — `null` = sem base */
  prob: number | null;
  /** linha do mercado (1.5, 2.5, 8.5…), quando houver */
  linha: number | null;
  /** odd da âncora Pinnacle (null = não cotado) */
  odd: number | null;
  /** EV em % sobre a odd da âncora (null sem odd/prob) */
  ev: number | null;
  /** jogos que entraram na conta */
  amostra: number;
  /** métrica derivada (ex.: escanteios de 1º tempo estimados) */
  estimado: boolean;
  /** base do número, em texto curto */
  detalhe: string;
};

/**
 * Ordem fixa do card — é a mesma leitura do produto: resultado, mercados de
 * gols e, por último, escanteios. Mexer aqui muda a tela; mexer no motor não.
 */
export const ORDEM_CARD = [
  "1x2_home",
  "1x2_draw",
  "1x2_away",
  "btts",
  "over15_jogo",
  "over25_jogo",
  "under25_jogo",
  "escanteios_jogo_85",
] as const;

const num = (v: unknown): number | null => {
  const n = Number(v);
  return v == null || !Number.isFinite(n) ? null : n;
};

const arred4 = (v: number): number => Math.round(v * 10000) / 10000;

/** Odd: âncora do mercado primeiro, depois a odd do payload da partida. */
function escolherOdd(ancora: unknown, alternativa: unknown): number | null {
  const a = num(ancora);
  if (a != null && a > 1) return a;
  const b = num(alternativa);
  return b != null && b > 1 ? b : null;
}

function linha(
  id: string,
  rotulo: string,
  grupo: GrupoCard,
  prob: number | null,
  opts: { linha?: number | null; odd?: number | null; amostra?: number | null; estimado?: boolean; detalhe?: string } = {},
): MercadoEsperado {
  const odd = opts.odd && opts.odd > 1 ? opts.odd : null;
  return {
    id,
    rotulo,
    grupo,
    prob: prob == null || !Number.isFinite(prob) ? null : arred4(prob),
    linha: opts.linha ?? null,
    odd,
    // EV arredondado a 0,1 p.p.: é o número que a UI mostra e evita ruído de
    // ponto flutuante (0.55 × 1.85 vira 1.8%, não 1.750000000000007).
    ev: prob != null && odd != null ? Math.round(evPct(prob, odd) * 10) / 10 : null,
    amostra: Number(opts.amostra) || 0,
    estimado: !!opts.estimado,
    detalhe: opts.detalhe || "",
  };
}

/**
 * Monta as 8 linhas do card.
 *
 * `mercados` e `probs` são independentes: se só um lado chegou, o card ainda
 * monta o que dá — o resto sai "sem dados" em vez de a tela sumir.
 */
export function montarMercadosEsperados(input: {
  mercados?: readonly MercadoProb[] | null;
  probs?: ProbsCard | null;
  odds?: Partial<Record<"home" | "draw" | "away" | "over" | "under" | "btts", number | null>> | null;
  /** jogos da base do veredito (para as linhas de resultado) */
  amostra?: number | null;
}): MercadoEsperado[] {
  const porId = new Map<string, MercadoProb>((input.mercados || []).map((m) => [m.id, m]));
  const p = input.probs || null;
  const odds = input.odds || {};
  const base = Number(input.amostra) || 0;

  const doMotor = (id: string): MercadoProb | null => porId.get(id) || null;

  const bttsM = doMotor("btts");
  const over15M = doMotor("over15_jogo");
  const over25M = doMotor("over25_jogo");
  const cornersM = doMotor("escanteios_jogo_85");

  const linhas: Record<string, MercadoEsperado> = {
    "1x2_home": linha("1x2_home", "Vitória do mandante", "1x2", p?.home ?? null, {
      odd: escolherOdd(null, odds.home),
      amostra: base,
      detalhe: "Forma 70% + H2H 30%",
    }),
    "1x2_draw": linha("1x2_draw", "Empate", "1x2", p?.draw ?? null, {
      odd: escolherOdd(null, odds.draw),
      amostra: base,
      detalhe: "Forma 70% + H2H 30%",
    }),
    "1x2_away": linha("1x2_away", "Vitória do visitante", "1x2", p?.away ?? null, {
      odd: escolherOdd(null, odds.away),
      amostra: base,
      detalhe: "Forma 70% + H2H 30%",
    }),
    btts: linha("btts", "Ambas marcam", "gols", bttsM?.prob ?? p?.btts ?? null, {
      odd: escolherOdd(bttsM?.oddAncora, odds.btts),
      amostra: bttsM?.amostra ?? base,
      detalhe: bttsM?.detalhe || "Poisson dos últimos 10 jogos",
    }),
    over15_jogo: linha("over15_jogo", "Over 1.5 gols", "gols", over15M?.prob ?? null, {
      linha: 1.5,
      odd: escolherOdd(over15M?.oddAncora, null),
      amostra: over15M?.amostra ?? 0,
      detalhe: over15M?.detalhe || "Poisson dos últimos 10 jogos",
    }),
    over25_jogo: linha("over25_jogo", "Over 2.5 gols", "gols", over25M?.prob ?? p?.over25 ?? null, {
      linha: 2.5,
      odd: escolherOdd(over25M?.oddAncora, odds.over),
      amostra: over25M?.amostra ?? base,
      detalhe: over25M?.detalhe || "Poisson dos últimos 10 jogos",
    }),
    under25_jogo: linha("under25_jogo", "Under 2.5 gols", "gols", p?.under25 ?? null, {
      linha: 2.5,
      odd: escolherOdd(null, odds.under),
      amostra: base,
      detalhe: "Complemento exato do Over 2.5",
    }),
    escanteios_jogo_85: linha("escanteios_jogo_85", "Escanteios 8.5+", "escanteios", cornersM?.prob ?? null, {
      linha: 8.5,
      odd: escolherOdd(cornersM?.oddAncora, null),
      amostra: cornersM?.amostra ?? 0,
      estimado: !!cornersM?.estimado,
      detalhe: cornersM?.detalhe || "Média de escanteios dos últimos 10 jogos",
    }),
  };

  /* A ordem é contrato de tela: `ORDEM_CARD` manda, o resto (se um dia existir)
     fica de fora — o card é de 8 linhas, não de "todas as linhas". */
  return ORDEM_CARD.map((id) => linhas[id]).filter(Boolean);
}

/** true quando pelo menos uma linha tem probabilidade — senão o card avisa. */
export function temAlgumNumero(linhas: readonly MercadoEsperado[]): boolean {
  return linhas.some((l) => l.prob != null);
}

/** Linhas com EV positivo (≥ `pisoEv`), das maiores para as menores. */
export function melhoresDoCard(linhas: readonly MercadoEsperado[], pisoEv = 0): MercadoEsperado[] {
  return linhas
    .filter((l) => l.ev != null && l.ev > pisoEv)
    .sort((a, b) => (b.ev ?? 0) - (a.ev ?? 0));
}
