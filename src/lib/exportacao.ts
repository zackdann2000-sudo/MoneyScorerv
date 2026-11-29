/**
 * EXPORTAÇÃO — as linhas que viram CSV/XLSX nas rotas de download.
 *
 * Módulo PURO (sem DB, sem rede, sem Response): recebe as picks já lidas e
 * devolve `cabecalho` + `linhas` no formato que `lib/csv.ts` e `lib/xlsx.ts`
 * consomem. Assim o mesmo recorte alimenta os dois formatos e o teste cobre a
 * conta sem subir servidor.
 *
 * ## Regra de honestidade da planilha
 *
 *  • `null` vira célula VAZIA (nunca 0, nunca "—") — quem lê a planilha precisa
 *    distinguir "não medido" de "medido e deu zero";
 *  • TRUST só é exportado quando foi congelado no momento do pick;
 *  • `Banker` é derivado da MESMA régua da tela (`ehBanker`), não de um corte
 *    paralelo que poderia divergir.
 */
import type { CelulaCSV } from "./csv";
import { ehBanker, faixaDaConfianca, type PickConfianca } from "./bankers";

/** Colunas da planilha de picks — uma linha por palpite publicado. */
export const CABECALHO_PICKS: string[] = [
  "Data",
  "Liga",
  "Mandante",
  "Visitante",
  "Mercado",
  "Linha",
  "Odd",
  "Prob. modelo %",
  "EV %",
  "Stake % banca",
  "TRUST /10",
  "Faixa TRUST",
  "Banker",
  "CLV %",
  "Status",
  "Placar",
  "Por quê",
];

const placar = (p: PickConfianca): string =>
  p.homeScore != null && p.awayScore != null ? `${p.homeScore}-${p.awayScore}` : "";

/** O que vai em `Status`: o banco guarda exatamente esses três estados. */
const STATUS: Record<string, string> = { green: "green", red: "red", pendente: "pendente" };

const statusLegivel = (s: string): string => STATUS[s] ?? s;

/**
 * Linhas da planilha de picks, na ordem recebida.
 *
 * Percentuais são exportados em PONTOS percentuais (78,5 e não 0,785) — a mesma
 * unidade que a tela mostra, para ninguém precisar converter na mão.
 */
export function linhasPicks(picks: PickConfianca[]): CelulaCSV[][] {
  return picks.map((p) => [
    p.matchDate,
    p.leagueName,
    p.homeName,
    p.awayName,
    p.rotulo || p.mercado,
    p.linha,
    p.odd != null ? +p.odd.toFixed(3) : null,
    p.probModelo != null ? +(p.probModelo * 100).toFixed(1) : null,
    p.evPct != null ? +p.evPct.toFixed(1) : null,
    p.stake != null ? +p.stake.toFixed(2) : null,
    p.trust != null ? +p.trust.toFixed(1) : null,
    p.trust != null ? faixaDaConfianca(p.trust).rotulo : "",
    ehBanker(p) ? "sim" : "não",
    p.clvPct != null ? +p.clvPct.toFixed(2) : null,
    statusLegivel(p.status),
    placar(p),
    p.porque ?? "",
  ]);
}

/** Colunas da planilha de faixas de confiança (calibração). */
export const CABECALHO_FAIXAS: string[] = [
  "Faixa de TRUST",
  "Banker",
  "Picks",
  "Liquidadas",
  "Greens",
  "Reds",
  "Pendentes",
  "Acerto %",
  "ROI %",
  "Lucro (u)",
  "Odd média",
  "CLV médio %",
  "Picks com CLV",
];

export type LinhaFaixaExport = {
  rotulo: string;
  banker: boolean;
  picks: number;
  liquidadas: number;
  greens: number;
  reds: number;
  pendentes: number;
  acerto: number | null;
  roi: number | null;
  lucro: number;
  oddMedia: number | null;
  clvMedio: number | null;
  comClv: number;
};

export function linhasFaixas(faixas: LinhaFaixaExport[]): CelulaCSV[][] {
  return faixas.map((f) => [
    f.rotulo,
    f.banker ? "sim" : "não",
    f.picks,
    f.liquidadas,
    f.greens,
    f.reds,
    f.pendentes,
    f.acerto,
    f.roi,
    +f.lucro.toFixed(2),
    f.oddMedia,
    f.clvMedio,
    f.comClv,
  ]);
}

/** Colunas da série diária — o equivalente ao CSV diário do histórico. */
export const CABECALHO_DIARIO: string[] = [
  "Data",
  "Picks",
  "Liquidadas",
  "Greens",
  "Reds",
  "Pendentes",
  "Acerto %",
  "Bankers",
  "Bankers liquidadas",
  "Bankers greens",
  "Acerto Bankers %",
];

export type LinhaDia = {
  data: string;
  picks: number;
  liquidadas: number;
  greens: number;
  reds: number;
  pendentes: number;
  acerto: number | null;
  bankers: number;
  bankersLiquidadas: number;
  bankersGreens: number;
  acertoBankers: number | null;
};

/**
 * Agrega o ledger por dia (ordem crescente de data).
 *
 * Dias sem pick não aparecem: a planilha lista os dias que existiram, e quem
 * quiser a linha do tempo contínua usa os gráficos da tela, que já desenham o
 * intervalo real. `acerto` é `null` quando o dia não teve liquidação.
 */
export function agregarPorDia(picks: PickConfianca[]): LinhaDia[] {
  const mapa = new Map<string, PickConfianca[]>();
  for (const p of picks) {
    const d = p.matchDate || "";
    if (!d) continue;
    const atual = mapa.get(d);
    if (atual) atual.push(p);
    else mapa.set(d, [p]);
  }

  const linhas: LinhaDia[] = [];
  for (const [data, doDia] of mapa) {
    const liq = doDia.filter((p) => p.status === "green" || p.status === "red");
    const greens = liq.filter((p) => p.status === "green").length;
    const bank = doDia.filter((p) => ehBanker(p));
    const bankLiq = bank.filter((p) => p.status === "green" || p.status === "red");
    const bankGreens = bankLiq.filter((p) => p.status === "green").length;
    linhas.push({
      data,
      picks: doDia.length,
      liquidadas: liq.length,
      greens,
      reds: liq.length - greens,
      pendentes: doDia.length - liq.length,
      acerto: liq.length ? Math.round((greens / liq.length) * 1000) / 10 : null,
      bankers: bank.length,
      bankersLiquidadas: bankLiq.length,
      bankersGreens: bankGreens,
      acertoBankers: bankLiq.length ? Math.round((bankGreens / bankLiq.length) * 1000) / 10 : null,
    });
  }

  return linhas.sort((a, b) => a.data.localeCompare(b.data));
}

export function linhasDiarias(dias: LinhaDia[]): CelulaCSV[][] {
  return dias.map((d) => [
    d.data,
    d.picks,
    d.liquidadas,
    d.greens,
    d.reds,
    d.pendentes,
    d.acerto,
    d.bankers,
    d.bankersLiquidadas,
    d.bankersGreens,
    d.acertoBankers,
  ]);
}
