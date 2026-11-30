/**
 * Vocabulário único de mercado/seleção do hub.
 *
 * Existe para que a MESMA string apareça na home (`homeDashboard`), na lista de
 * jogos (`/api/matches` → `GamesBoard`) e em qualquer tela futura. Antes cada
 * módulo carregava o próprio dicionário e a mesma value bet podia sair como
 * "1X2 · Away" numa tela e "Fora" na outra — a "duas verdades" também era de
 * linguagem, não só de motor.
 *
 * Módulo puro: sem banco, sem rede, sem `Date.now()`.
 */

const MERCADO: Record<string, string> = {
  "1X2": "1X2",
  BTTS: "Ambas",
  "Over/Under": "Gols",
  DoubleChance: "Dupla",
  Corners: "Escanteios",
  Cards: "Cartões",
  HT: "1º tempo",
  "HT/FT": "HT/FT",
};

const SELECAO: Record<string, string> = {
  Home: "Casa",
  Draw: "Empate",
  Away: "Fora",
  Yes: "Sim",
  No: "Não",
  HomeOrDraw: "Casa/Empate",
  AwayOrDraw: "Fora/Empate",
  HomeOrAway: "Casa/Fora",
};

/** "Over/Under" + "Over 2.5" → "Gols · Mais de 2.5". */
export function rotuloPick(market: string, selection: string): string {
  const m = MERCADO[market] ?? market;
  const s = SELECAO[selection] ?? selection.replace(/^Over /, "Mais de ").replace(/^Under /, "Menos de ");
  return `${m} · ${s}`;
}

/**
 * Rótulo curto para a coluna de valor da lista (cabe em 1 linha de celular).
 * Cai para o nome do mercado quando a seleção já é legível ("Over 2.5").
 */
export function rotuloCurto(market: string, selection: string): string {
  if (selection === "Home") return "Casa vence";
  if (selection === "Away") return "Fora vence";
  if (selection === "Draw") return "Empate";
  if (selection === "Yes") return "Ambas marcam";
  if (selection === "No") return "Ambas não";
  const s = selection.replace(/^Over /, "Mais de ").replace(/^Under /, "Menos de ");
  return MERCADO[market] && market !== "1X2" ? s : s || rotuloPick(market, selection);
}
