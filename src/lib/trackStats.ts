/**
 * Matemática do Track Record — módulo PURO (sem DB, sem rede).
 *
 * ## Duas réguas, de propósito
 *
 * O projeto tem DUAS contabilidades e elas nunca se misturam:
 *
 *  1. **Painel logado (`/desempenho`)** — `calcularStats`. Unidade = % da banca
 *     (stake Half-Kelly × 100). É a régua do motor: sizing variável, reflete a
 *     gestão de risco real.
 *  2. **Ledger público (`/track-record`)** — `calcularLedgerPublico`. Unidade =
 *     1 aposta de valor 1. É a régua da AUDITORIA: stake fixo significa que o
 *     ROI não depende de quando o sizing do motor mudou, então o número de hoje
 *     continua comparável ao de seis meses atrás.
 *
 * Misturar as duas é o erro clássico: ROI Half-Kelly não é auditável por
 * terceiros (depende de parâmetros internos) e ROI de stake fixo não descreve a
 * operação real. Por isso são funções separadas e a tela diz qual está vendo.
 *
 * ## Push (empate técnico / anulação)
 *
 * `push` NÃO é vitória nem derrota: o stake volta. Regra dura nos dois módulos:
 *
 *   - push não entra no numerador de lucro (lucro = 0),
 *   - push **não entra no denominador** (stake devolvido não foi arriscado),
 *   - push não entra no `hitRate` (não é acerto).
 *
 * Se push entrar no denominador, ele dilui o ROI e esconde performance. Se
 * entrar no numerador como zero sem sair do denominador, idem. As duas coisas
 * foram evitadas explicitamente abaixo — e há teste para cada uma.
 */

export type TrackStats = {
  total: number;
  pendentes: number;
  greens: number;
  reds: number;
  /** Empates técnicos / anulações — fora de hit rate e de ROI. */
  pushes: number;
  /** Acertos / (acertos + erros). `push` não é acerto. */
  hitRate: number | null;
  unidades: number;
  /** Lucro / stake ARRISCADO. `push` fora do denominador. */
  roi: number | null;
  stakeTotal: number;
};

export type TrackRowLike = { status: string; stake: number; odd: number };

/** Linha mínima para o ledger público: só o que a conta de 1 unidade precisa. */
export type LedgerRowLike = {
  status: string;
  odd: number;
  oddFechamento?: number | null;
  clvPct?: number | null;
};

const LIQUIDADO = new Set(["green", "red", "push"]);

/**
 * Régua do painel logado — Half-Kelly, unidade = % da banca.
 *
 * Comportamento preservado: para dados sem `push` o retorno é idêntico ao de
 * antes da correção (é o que `scripts/test-track-record.ts` prova).
 */
export function calcularStats(rows: TrackRowLike[]): TrackStats {
  const liquidadas = rows.filter((r) => LIQUIDADO.has(r.status));
  const greens = liquidadas.filter((r) => r.status === "green").length;
  const reds = liquidadas.filter((r) => r.status === "red").length;
  const pushes = liquidadas.filter((r) => r.status === "push").length;

  let unidades = 0;
  let stakeTotal = 0;
  for (const r of liquidadas) {
    if (r.status === "push") continue; // stake devolvido: não soma lucro nem denominador
    const un = Number(r.stake) * 100; // % da banca
    stakeTotal += un;
    unidades += r.status === "green" ? un * (Number(r.odd) - 1) : -un;
  }

  const decididas = greens + reds;
  const hitRate = decididas ? (greens / decididas) * 100 : null;

  return {
    total: rows.length,
    pendentes: rows.length - liquidadas.length,
    greens,
    reds,
    pushes,
    hitRate,
    unidades: +unidades.toFixed(2),
    roi: stakeTotal > 0 ? +((unidades / stakeTotal) * 100).toFixed(2) : null,
    stakeTotal: +stakeTotal.toFixed(2),
  };
}

/**
 * Régua do ledger público — **1 unidade fixa por pick**.
 *
 * É a conta que um terceiro consegue refazer na mão com uma calculadora:
 *
 *   green → +1 × (odd − 1)
 *   red   → −1
 *   push  →  0     (stake devolvido; fora do numerador E do denominador)
 *
 * `roi = Σ lucro / n° de picks decididos × 100`. Não depende de `stake` gravado,
 * então o número não muda se o motor mudar o sizing amanhã.
 */
export function calcularLedgerPublico(rows: LedgerRowLike[]): TrackStats {
  const liquidadas = rows.filter((r) => LIQUIDADO.has(r.status));
  const greens = liquidadas.filter((r) => r.status === "green").length;
  const reds = liquidadas.filter((r) => r.status === "red").length;
  const pushes = liquidadas.filter((r) => r.status === "push").length;

  let unidades = 0;
  for (const r of liquidadas) {
    if (r.status === "push") continue;
    unidades += r.status === "green" ? Number(r.odd) - 1 : -1;
  }

  const decididas = greens + reds; // stake arriscado, em unidades de 1
  const hitRate = decididas ? (greens / decididas) * 100 : null;

  return {
    total: rows.length,
    pendentes: rows.length - liquidadas.length,
    greens,
    reds,
    pushes,
    hitRate,
    unidades: +unidades.toFixed(2),
    roi: decididas > 0 ? +((unidades / decididas) * 100).toFixed(2) : null,
    stakeTotal: decididas,
  };
}

/**
 * CLV médio do ledger público, em %.
 *
 * Só entram linhas com as DUAS pontas da MESMA casa (abertura e fechamento).
 * Sem as duas, a linha não entra na média — nunca se estima a metade que falta.
 * Devolve `null` quando nenhuma linha tem par completo: a tela mostra "—".
 */
export function clvMedioLedger(rows: LedgerRowLike[]): { media: number | null; amostra: number } {
  const comPar = rows.filter(
    (r) => r.clvPct != null && Number.isFinite(r.clvPct),
  );
  if (!comPar.length) return { media: null, amostra: 0 };
  const soma = comPar.reduce((acc, r) => acc + Number(r.clvPct), 0);
  return { media: +(soma / comPar.length).toFixed(2), amostra: comPar.length };
}

/**
 * Curva de banca em unidades (1 unidade/pick), acumulada na ordem dada.
 *
 * A ordem é responsabilidade de quem chama (o SQL ordena por `settledAt, id`).
 * Pura de propósito: dá para testar sem banco e a curva da tela é a mesma que
 * o teste confere.
 */
export function curvaDeBanca(
  rows: Array<{ settledAt: Date | string | null; status: string; odd: number }>,
): Array<{ t: string; banca: number }> {
  let acc = 0;
  const out: Array<{ t: string; banca: number }> = [];
  for (const r of rows) {
    if (!LIQUIDADO.has(r.status)) continue;
    if (r.status !== "push") acc += r.status === "green" ? Number(r.odd) - 1 : -1;
    out.push({
      t: r.settledAt instanceof Date ? r.settledAt.toISOString() : String(r.settledAt ?? ""),
      banca: +acc.toFixed(2),
    });
  }
  return out;
}
