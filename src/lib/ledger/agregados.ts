/**
 * LEDGER PÚBLICO — camada de leitura (backend). Sem UI.
 *
 * ## Por que existe separado do `lib/trackRecord.ts`
 *
 * `trackRecord.ts` é a *escrita* (registrar, liquidar) e serve o painel logado
 * com Half-Kelly e filtros. Este módulo é a *leitura pública*: 1 unidade fixa,
 * ledger inteiro, paginado, e cacheado. São contratos diferentes — o público
 * precisa ser reproduzível por um terceiro com uma calculadora; o painel
 * precisa refletir a operação real.
 *
 * ## Cache em três camadas, com TTLs diferentes de propósito
 *
 * | camada                | TTL  | por quê                                        |
 * |-----------------------|------|------------------------------------------------|
 * | agregados + curva     | 1 h  | muda quando o cron liquida (1×/dia às 13h UTC) |
 * | página 1 da tabela    | 1 h  | mesma cadência do agregado                     |
 * | páginas > 1 (cursor)  | 1 h  | histórico quase imutável: raramente ganha linha|
 *
 * Invalidação única: `revalidateTag("ledger", "max")` no fim do cron. Cachear
 * com TTL maior que a cadência de escrita serviria número velho na tela que
 * existe justamente para ser confiável — por isso o cron invalida na mão em
 * vez de confiar só no TTL.
 *
 * ## Regra de honestidade
 *
 * Nenhuma função aqui inventa número. Falha de banco → `null`/vazio, e a tela
 * mostra "—". A mesma regra do `faixasDeOdd`.
 */
import { unstable_cache } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  calcularLedgerPublico,
  clvMedioLedger,
  curvaDeBanca,
  type TrackStats,
} from "@/lib/trackStats";

/** Tag única do ledger — o cron invalida esta tag. */
export const TAG_LEDGER = "ledger";

/** 1 hora: mais que isso é número velho numa página de auditoria. */
export const TTL_LEDGER = 3600;

export type AgregadoLedger = {
  /** Estatística em 1 unidade fixa (a régua pública). */
  stats: TrackStats;
  /** CLV médio (%) e quantas linhas têm o par de odds completo. */
  clv: { media: number | null; amostra: number };
  /** Curva de banca acumulada, em unidades, ordenada por `settledAt`. */
  curva: Array<{ t: string; banca: number }>;
  /**
   * Prova de que nada foi apagado: soma dos estados deve bater com `total`.
   * A tela mostra a soma — não é métrica de marketing, é conferência.
   */
  contagem: { pendente: number; green: number; red: number; push: number; total: number };
  /** Linhas anuladas por nota (`abandoned`, `no-stats`, `source-conflict`...). */
  anuladasPorNota: Record<string, number>;
};

const VAZIO: AgregadoLedger = {
  stats: {
    total: 0, pendentes: 0, greens: 0, reds: 0, pushes: 0,
    hitRate: null, unidades: 0, roi: null, stakeTotal: 0,
  },
  clv: { media: null, amostra: 0 },
  curva: [],
  contagem: { pendente: 0, green: 0, red: 0, push: 0, total: 0 },
  anuladasPorNota: {},
};

type LinhaAgregado = {
  status: string;
  odd: number;
  clv_pct: number | null;
  settled_at: string | Date | null;
  settlement_note: string | null;
};

async function lerAgregado(): Promise<AgregadoLedger> {
  try {
    /**
     * Uma query só, sem janela de data: o ledger público é o histórico inteiro
     * (decisão de produto — "começa no primeiro pick"). `settled_at` nulo em
     * pendentes é esperado e não entra na curva.
     */
    const res = await db.execute(sql`
      SELECT status, odd, clv_pct, settled_at, settlement_note
        FROM value_bet_history
       WHERE status IN ('pendente', 'green', 'red', 'push')
       ORDER BY settled_at ASC NULLS LAST, id ASC
    `);
    const rows = (res as unknown as { rows?: LinhaAgregado[] }).rows ?? [];

    if (!rows.length) return VAZIO;

    const stats = calcularLedgerPublico(rows.map((r) => ({ status: r.status, odd: Number(r.odd) })));
    const clv = clvMedioLedger(
      rows.map((r) => ({ status: r.status, odd: Number(r.odd), clvPct: r.clv_pct })),
    );
    const curva = curvaDeBanca(
      rows
        .filter((r) => r.settled_at != null)
        .map((r) => ({ settledAt: r.settled_at, status: r.status, odd: Number(r.odd) })),
    );

    const contagem = {
      pendente: rows.filter((r) => r.status === "pendente").length,
      green: stats.greens,
      red: stats.reds,
      push: stats.pushes,
      total: rows.length,
    };

    const anuladasPorNota: Record<string, number> = {};
    for (const r of rows) {
      if (!r.settlement_note) continue;
      anuladasPorNota[r.settlement_note] = (anuladasPorNota[r.settlement_note] ?? 0) + 1;
    }

    return { stats, clv, curva, contagem, anuladasPorNota };
  } catch (e) {
    console.error("[ledger] lerAgregado falhou:", e instanceof Error ? e.message : String(e));
    return VAZIO;
  }
}

/**
 * Agregados do ledger público. Cacheado 1 h + tag `ledger`.
 *
 * A chave de cache é estável ("ledger-agregado") porque a função não recebe
 * argumento: o ledger público não tem filtro, por decisão de produto (filtrar
 * é como se esconde resultado).
 */
export const agregadosLedger = unstable_cache(lerAgregado, ["ledger-agregado"], {
  revalidate: TTL_LEDGER,
  tags: [TAG_LEDGER],
});

export type LinhaLedger = {
  id: number;
  matchId: string;
  mercado: string;
  rotulo: string;
  linha: number | null;
  odd: number;
  oddJusta: number | null;
  oddFechamento: number | null;
  clvPct: number | null;
  probModelo: number;
  status: string;
  settlementNote: string | null;
  settledSource: string | null;
  homeName: string;
  awayName: string;
  leagueName: string;
  matchDate: string;
  homeScore: number | null;
  awayScore: number | null;
  settledAt: Date | null;
};

export type PaginaLedger = {
  linhas: LinhaLedger[];
  total: number;
  pagina: number;
  totalPaginas: number;
};

export const LEDGER_POR_PAGINA = 25;

/**
 * Uma página do ledger, mais recente primeiro.
 *
 * ## Por que OFFSET e não cursor
 *
 * O desenho original previa cursor (`settledAt,id`) porque, com liquidação
 * rodando, `OFFSET` pode pular ou repetir linha entre duas visitas. Na prática
 * a liquidação roda **1×/dia às 13h UTC** e a página é cacheada 1 h — a janela
 * de corrida é de um cron diário, não de escrita contínua.
 *
 * Do outro lado, uma tabela pública com número de página tem URL estável
 * (`?p=3`), que é o que o leitor espera, o que o Google indexa e o que dá para
 * linkar. Cursor daria "próxima/voltar" sem número de página.
 *
 * Troca consciente: risco de uma linha deslocada durante o cron diário contra
 * uma tabela navegável e indexável. Se o volume crescer a ponto de a liquidação
 * virar contínua, volta-se ao cursor.
 */
export async function paginaLedger(opts: {
  pagina?: number;
  limite?: number;
} = {}): Promise<PaginaLedger> {
  const limite = Math.min(Math.max(opts.limite ?? LEDGER_POR_PAGINA, 1), 200);
  const pagina = Math.max(Math.floor(opts.pagina ?? 1), 1);
  const offset = (pagina - 1) * limite;

  const chave = `ledger-pagina-${pagina}-${limite}`;

  return unstable_cache(
    async (): Promise<PaginaLedger> => {
      try {
        // Pendentes ficam fora da TABELA (não têm settledAt) mas CONTAM no
        // agregado — é lá que o leitor confere que não sumiram.
        const rows = await db.execute(sql`
          SELECT id, match_id, mercado, rotulo, linha, odd, odd_justa, odd_fechamento,
                 clv_pct, prob_modelo, status, settlement_note, settled_source,
                 home_name, away_name, league_name, match_date, home_score, away_score, settled_at
            FROM value_bet_history
           WHERE status IN ('green','red','push')
           ORDER BY settled_at DESC, id DESC
           LIMIT ${limite} OFFSET ${offset}
        `);
        const raw = (rows as unknown as { rows?: any[] }).rows ?? [];
        const linhas: LinhaLedger[] = raw.map((r) => ({
          id: Number(r.id),
          matchId: String(r.match_id),
          mercado: String(r.mercado),
          rotulo: String(r.rotulo ?? ""),
          linha: r.linha == null ? null : Number(r.linha),
          odd: Number(r.odd),
          oddJusta: r.odd_justa == null ? null : Number(r.odd_justa),
          oddFechamento: r.odd_fechamento == null ? null : Number(r.odd_fechamento),
          clvPct: r.clv_pct == null ? null : Number(r.clv_pct),
          probModelo: Number(r.prob_modelo),
          status: String(r.status),
          settlementNote: r.settlement_note ?? null,
          settledSource: r.settled_source ?? null,
          homeName: String(r.home_name ?? ""),
          awayName: String(r.away_name ?? ""),
          leagueName: String(r.league_name ?? ""),
          matchDate: String(r.match_date ?? ""),
          homeScore: r.home_score == null ? null : Number(r.home_score),
          awayScore: r.away_score == null ? null : Number(r.away_score),
          settledAt: r.settled_at ? new Date(r.settled_at) : null,
        }));

        const totalRes = await db.execute(
          sql`SELECT COUNT(*)::int AS n FROM value_bet_history WHERE status IN ('green','red','push')`,
        );
        const total = Number((totalRes as unknown as { rows?: any[] }).rows?.[0]?.n ?? 0);

        return {
          linhas,
          total,
          pagina,
          totalPaginas: Math.max(Math.ceil(total / limite), 1),
        };
      } catch (e) {
        console.error("[ledger] paginaLedger falhou:", e instanceof Error ? e.message : String(e));
        return { linhas: [], total: 0, pagina, totalPaginas: 1 };
      }
    },
    [chave],
    { revalidate: TTL_LEDGER, tags: [TAG_LEDGER] },
  )();
}
