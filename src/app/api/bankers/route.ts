import { NextRequest, NextResponse } from "next/server";
import { dadosBankers } from "@/lib/bankersLedger";

export const dynamic = "force-dynamic";

/**
 * GET /api/bankers
 *
 * JSON do recorte Banker para a tela `/bankers`:
 *   · `resumo.faixas` → acerto/ROI por faixa de TRUST (calibração);
 *   · `resumo.bankers` e `resumo.geral` → os dois recortes lado a lado;
 *   · `hoje` → Bankers com jogo de hoje ou ainda pendentes (odd viva);
 *   · `recentes` → Bankers já resolvidos.
 *
 * Não calcula nada em cima do motor: lê o ledger. Se o banco falhar, volta 502
 * com os blocos vazios — a tela mostra estado explícito, nunca número inventado.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const hoje = sp.get("hoje") || undefined;
  const limite = Number(sp.get("limite") || 50);

  try {
    const d = await dadosBankers({ hoje, limite: Number.isFinite(limite) ? limite : 50 });
    return NextResponse.json(d);
  } catch (e: unknown) {
    return NextResponse.json(
      {
        error: e instanceof Error ? e.message : "Falha ao ler o ledger.",
        resumo: { faixas: [], bankers: null, geral: null },
        hoje: [],
        recentes: [],
        lidas: 0,
        geradoEm: new Date().toISOString(),
        falhou: true,
      },
      { status: 502 },
    );
  }
}
