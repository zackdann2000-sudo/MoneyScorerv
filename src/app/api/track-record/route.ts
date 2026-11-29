import { NextRequest, NextResponse } from "next/server";
import { settleAndReport } from "@/lib/engine";
import { auditPicks } from "@/lib/credibility";
import { faixasDeOdd, competenciaPorLigaMercado, ultimasPicksComMotivo, faixasDeConfianca } from "@/lib/trackRecord";

export const dynamic = "force-dynamic";

/**
 * GET → Track Record da tela `/desempenho`.
 *
 * Devolve quatro blocos independentes:
 *   · `...model`    → KPIs e previsões (engine.ts)
 *   · `audit`       → auditoria das picks publicadas (Money Tips)
 *   · `clv`         → faixas de odd + CLV médio da Pinnacle (value_bet_history)
 *   · `confianca`   → acerto por faixa de TRUST em 4 níveis (bankers.ts)
 *   · `competencia` → acerto, Brier e ROI por liga × mercado (competencia.ts)
 *   · `historico`   → últimas picks com o MOTIVO CONGELADO (motivoPick.ts)
 *
 * Todos rodam em paralelo e nenhum derruba a rota: se uma tabela ainda não
 * tiver os dados, o bloco volta vazio e a tela mostra o estado explícito
 * ("—" / "Aguardando dados"), nunca um número inventado.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  try {
    const [model, audit, clv, competencia, historico, confianca] = await Promise.all([
      settleAndReport(),
      auditPicks({ period: sp.get("period") || "30", league: sp.get("league") || "all", market: sp.get("market") || "all" }),
      faixasDeOdd(),
      competenciaPorLigaMercado(),
      ultimasPicksComMotivo(20),
      faixasDeConfianca(),
    ]);
    return NextResponse.json({ ...model, audit, clv, competencia, historico, confianca });
  } catch (e: any) {
    /* 502, não 200: falha de banco/engine é falha do servidor. O corpo segue
       degradado (a tela sabe desenhar "—"), mas o status precisa dizer a
       verdade para monitor, cache e qualquer cliente que olhe o código. */
    return NextResponse.json({
      error: e?.message,
      last30: { total: 0, greens: 0, reds: 0, pending: 0, acc: null },
      recent: [],
      picks: [],
      audit: null,
      clv: null,
      competencia: null,
      historico: [],
      confianca: [],
    }, { status: 502 });
  }
}
