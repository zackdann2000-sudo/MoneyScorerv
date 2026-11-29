/**
 * Leitura do ledger no recorte de Bankers — cola entre banco e telas.
 *
 * A conta é toda de `lib/bankers.ts` (puro); aqui só existe a divisão em três
 * blocos que as telas e os exports consomem:
 *
 *   · `resumo.faixas`  → acerto por faixa de confiança (a prova de calibração);
 *   · `hoje`           → Bankers com jogo de hoje ou ainda pendentes (odd viva);
 *   · `recentes`       → Bankers já resolvidos, do mais recente para o antigo.
 *
 * Nada é recalculado nem "reidratado": a linha publicada é a linha que aparece,
 * inclusive quando a pick errou.
 */
import { picksComConfianca } from "./trackRecord";
import {
  agruparPorConfianca,
  ehBanker,
  ordenarBankers,
  type PickConfianca,
  type ResumoConfianca,
} from "./bankers";

export type DadosBankers = {
  resumo: ResumoConfianca;
  /** Bankers com jogo de hoje ou ainda pendentes. */
  hoje: PickConfianca[];
  /** Bankers já liquidados, mais recentes primeiro. */
  recentes: PickConfianca[];
  /** Total de picks lidas do ledger (para a frase de amostra). */
  lidas: number;
  /** ISO do instante da leitura. */
  geradoEm: string;
  /** `true` = o banco falhou e o recorte está vazio (nunca número inventado). */
  falhou: boolean;
};

const dataSP = (d: Date = new Date()): string => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/** YYYY-MM-DD de hoje no fuso de Brasília — a mesma régua do ledger. */
export function hojeEmSP(d: Date = new Date()): string {
  return dataSP(d);
}

export type OpcoesDadosBankers = {
  /** Data de referência (YYYY-MM-DD). Padrão: hoje em Brasília. */
  hoje?: string;
  /** Máximo de linhas em `hoje` e em `recentes`. */
  limite?: number;
};

export async function dadosBankers(opcoes: OpcoesDadosBankers = {}): Promise<DadosBankers> {
  const hoje = opcoes.hoje ?? dataSP();
  const limite = Math.min(Math.max(1, opcoes.limite ?? 50), 200);

  const picks = await picksComConfianca();
  const bankers = picks.filter((p) => ehBanker(p));

  /* `hoje` inclui pendente de qualquer data: pick de ontem que ficou sem
   liquidação continua com mercado aberto e é a informação mais útil da tela. */
  const vivos = ordenarBankers(bankers.filter((p) => p.status === "pendente" || p.matchDate === hoje)).slice(0, limite);
  const resolvidos = ordenarBankers(bankers.filter((p) => p.status !== "pendente")).slice(0, limite);

  return {
    resumo: agruparPorConfianca(picks),
    hoje: vivos,
    recentes: resolvidos,
    lidas: picks.length,
    geradoEm: new Date().toISOString(),
    falhou: picks.length === 0,
  };
}
