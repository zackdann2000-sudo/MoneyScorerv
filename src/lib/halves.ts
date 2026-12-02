import type { HalvesLado, HalvesMetrics } from "@/db/schema";

/**
 * Extração PURA das estatísticas por tempo (1º/2º) vindas da Bzzoiro.
 *
 * O fornecedor `/events/{id}/stats/` devolve `stats.first_half.home/away` e
 * `stats.second_half.home/away` com as mesmas 41 métricas da partida inteira.
 * Aqui só ficamos com o subconjunto que os mercados de período consomem —
 * linha pequena e formato estável — e, sobretudo, NÃO inventamos número:
 * métrica ausente ou não numérica vira `null`, nunca `0`.
 *
 * Regra de cartões: o total de cartões de um tempo só existe quando AMBAS as
 * chaves (`yellow_cards` e `red_cards`) vieram numéricas; se faltar uma, o
 * total é desconhecido (`null`) e o mercado correspondente fica "Indisponível".
 */

/** Métricas curadas + como aparecem no fornecedor. `chave` é documental. */
export const METRICAS_HALVES = [
  { id: "corners", rotulo: "Escanteios", chave: "corner_kicks" },
  { id: "cards", rotulo: "Cartões", chave: "yellow_cards + red_cards" },
  { id: "shots", rotulo: "Finalizações", chave: "total_shots" },
  { id: "sot", rotulo: "Chutes no gol", chave: "shots_on_target" },
  { id: "offsides", rotulo: "Impedimentos", chave: "offsides" },
  { id: "fouls", rotulo: "Faltas", chave: "fouls" },
  { id: "saves", rotulo: "Defesas", chave: "total_saves" },
] as const;

export type MetricaHalvesId = (typeof METRICAS_HALVES)[number]["id"];

/** Converte para número finito ou `null` — nunca inventa zero. */
function num(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Total de cartões de um tempo: só quando amarelo E vermelho são numéricos.
 * Faltando um, devolve `null` (total desconhecido).
 */
export function somaCartoes(amarelo: unknown, vermelho: unknown): number | null {
  const a = num(amarelo);
  const b = num(vermelho);
  if (a == null || b == null) return null;
  return a + b;
}

/**
 * Extrai as métricas curadas de UM lado (`home` ou `away`) de UM tempo.
 * Devolve `null` se o objeto não existir ou se todas as métricas forem nulas.
 */
export function extrairLadoMetrics(bruto: unknown): HalvesMetrics | null {
  if (!bruto || typeof bruto !== "object") return null;
  const o = bruto as Record<string, unknown>;
  const m: HalvesMetrics = {
    corners: num(o.corner_kicks),
    cards: somaCartoes(o.yellow_cards, o.red_cards),
    shots: num(o.total_shots),
    sot: num(o.shots_on_target),
    offsides: num(o.offsides),
    fouls: num(o.fouls),
    saves: num(o.total_saves),
  };
  const algum = Object.values(m).some((v) => v != null);
  return algum ? m : null;
}

/**
 * Extrai um tempo inteiro (`{ home, away }`). Se qualquer lado faltar, devolve
 * `null` — meio tempo sem os dois lados não serve para comparar casa × fora.
 */
export function extrairHalves(periodoBruto: unknown): HalvesLado | null {
  if (!periodoBruto || typeof periodoBruto !== "object") return null;
  const p = periodoBruto as Record<string, unknown>;
  const home = extrairLadoMetrics(p.home);
  const away = extrairLadoMetrics(p.away);
  if (!home || !away) return null;
  return { home, away };
}

/**
 * Recebe o `stats` cru do fornecedor e devolve os dois tempos já curados.
 * Independe do outro: um tempo pode existir sem o outro.
 */
export function extrairHalvesDoStats(statsBruto: unknown): {
  firstHalf: HalvesLado | null;
  secondHalf: HalvesLado | null;
} {
  const s = (statsBruto && typeof statsBruto === "object" ? statsBruto : {}) as Record<
    string,
    unknown
  >;
  return {
    firstHalf: extrairHalves(s.first_half),
    secondHalf: extrairHalves(s.second_half),
  };
}

/** Métricas de um lado a partir do ponto de vista do time analisado. */
export function metricasPorLado(lado: HalvesLado, como: "casa" | "fora"): HalvesMetrics {
  return como === "casa" ? lado.home : lado.away;
}
