/**
 * Resolução de mercado — "a seleção ganhou, perdeu ou não conta?".
 *
 * Módulo PURO (sem banco, sem rede) de propósito: a mesma regra é usada por
 * três lugares que não podem divergir:
 *   1. `settle.ts`, que liquida `hub_opportunity` e grava o lucro;
 *   2. a página `/palpite-futebol-ontem`, que mostra Green/Red no render
 *      (assim ela não depende do cron de liquidação ter rodado);
 *   3. o teste.
 *
 * Se um dia esta função mudar, o ledger e a página de ontem mudam juntos —
 * era exatamente esse o risco de ter duas cópias.
 */

export type SettleOutcome = "won" | "lost" | "void";

/** Nome público do resultado, para a UI de ontem. */
export type ResultadoPublico = "green" | "red" | "void";

/**
 * `market`/`selection` são exatamente as strings gravadas em `hub_prediction`
 * (1X2/Home, BTTS/Yes, Over-Under/Over 2.5, DoubleChance/HomeOrDraw).
 *
 * `void` cobre linha batida no número exato (Over 3.5 com 4 gols nunca cai
 * aqui: 4 > 3.5) e seleção não reconhecida — que é o caso de mercado novo
 * publicado antes desta função saber resolvê-lo.
 */
export function resolveSelection(
  market: string,
  selection: string,
  homeScore: number,
  awayScore: number,
): SettleOutcome {
  const total = homeScore + awayScore;
  switch (market) {
    case "1X2":
      if (selection === "Home") return homeScore > awayScore ? "won" : "lost";
      if (selection === "Draw") return homeScore === awayScore ? "won" : "lost";
      if (selection === "Away") return awayScore > homeScore ? "won" : "lost";
      return "void";
    case "BTTS":
      if (selection === "Yes") return homeScore > 0 && awayScore > 0 ? "won" : "lost";
      if (selection === "No") return homeScore === 0 || awayScore === 0 ? "won" : "lost";
      return "void";
    case "Over/Under": {
      const m = selection.match(/^(Over|Under)\s+(\d+(?:\.\d+)?)$/);
      if (!m) return "void";
      const line = Number(m[2]);
      if (total === line) return "void";
      const over = total > line;
      return (m[1] === "Over") === over ? "won" : "lost";
    }
    case "DoubleChance":
      if (selection === "HomeOrDraw") return homeScore >= awayScore ? "won" : "lost";
      if (selection === "AwayOrDraw") return awayScore >= homeScore ? "won" : "lost";
      if (selection === "HomeOrAway") return homeScore !== awayScore ? "won" : "lost";
      return "void";
    default:
      return "void";
  }
}

/** Tradução para o que o público entende: verde, vermelho ou não contou. */
export function resultadoPublico(outcome: SettleOutcome): ResultadoPublico {
  if (outcome === "won") return "green";
  if (outcome === "lost") return "red";
  return "void";
}

export function profitOf(outcome: SettleOutcome, odds: number): number {
  if (outcome === "won") return Number((odds - 1).toFixed(4));
  if (outcome === "lost") return -1;
  return 0;
}

/** Arredondamento do xG para placar: para baixo, e para cima a partir de ,9. */
export function goalsFromXg(xg: number): number {
  const frac = xg - Math.floor(xg);
  return frac >= 0.9 ? Math.ceil(xg) : Math.floor(xg);
}
