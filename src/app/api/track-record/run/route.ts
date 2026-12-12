import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { registrarOportunidadesDoDia, liquidarPendentes, estatisticas, faixasDeOdd } from "@/lib/trackRecord";
import { motivoCronAutorizado, respostaNaoAutorizado } from "@/lib/cronAuth";
import { TAG_LEDGER } from "@/lib/ledger/agregados";

/**
 * Invalida o cache do ledger público depois de escrever.
 *
 * Por que na mão e não só por TTL: o ledger é a página que existe para ser
 * confiável; servir ROI velho por até 1 h depois de uma liquidação seria
 * exatamente o tipo de atraso que cobramos dos outros.
 *
 * Next 16 exige o `profile` em `revalidateTag` — "max" purga a entrada inteira.
 * Falha aqui NÃO derruba o cron: o TTL ainda expira sozinho.
 */
function invalidarLedger(acao: string) {
  if (acao !== "liquidar" && acao !== "tudo") return "n/a";
  try {
    revalidateTag(TAG_LEDGER, "max");
    return "ok";
  } catch (e) {
    console.error("[track-record] revalidateTag falhou:", e instanceof Error ? e.message : String(e));
    return "falhou";
  }
}

export const dynamic = "force-dynamic";
// 300s = teto do plano Hobby (Fluid Compute). A liquidação + registro ficam
// bem abaixo disso; a margem é para pior caso (fonte lenta, muitos jogos).
export const maxDuration = 300;

/**
 * Track record — registra oportunidades, liquida jogos encerrados e devolve stats.
 *
 * GET  → roda registro + liquidação + stats (Vercel Cron, diário 13:00 UTC = 10h BRT)
 * GET  ?acao=stats → só as estatísticas (read-only)
 * POST → idem ao GET (curl manual), aceita body { acao, date, dias }
 *
 * Segurança (mesmo esquema das outras rotas internas):
 *   - Vercel Cron: `Authorization: Bearer $CRON_SECRET`
 *   - Manual: header `x-cron-secret: <CRON_SECRET>` ou `?secret=<CRON_SECRET>`
 */
export async function GET(req: NextRequest) {
  const motivo = motivoCronAutorizado(req);
  if (!motivo) {
    const bloqueio = respostaNaoAutorizado();
    return NextResponse.json(bloqueio.body, { status: bloqueio.status });
  }
  const acao = req.nextUrl.searchParams.get("acao") ?? "tudo";
  if (acao === "stats") {
    try {
      return NextResponse.json(await estatisticas());
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || "Falha ao ler estatísticas." }, { status: 502 });
    }
  }
  try {
    const out: any = { acao, motivo };
    if (acao === "registrar" || acao === "tudo") {
      out.registro = await registrarOportunidadesDoDia({
        date: req.nextUrl.searchParams.get("date") ?? undefined,
      });
    }
    if (acao === "liquidar" || acao === "tudo") {
      out.liquidacao = await liquidarPendentes({ dias: Number(req.nextUrl.searchParams.get("dias") ?? 10) });
    }
    out.estatisticas = await estatisticas();
    // Faixas de odd + CLV: é o que a tela /desempenho mostra, devolvido aqui
    // para dar para conferir a captura de fechamento sem abrir o banco.
    out.clv = await faixasDeOdd();
    out.cacheLedger = invalidarLedger(acao);
    return NextResponse.json(out);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Falha no track record." }, { status: 502 });
  }
}

/** POST = curl manual; aceita body { acao, date, dias } igual ao GET. */
export async function POST(req: NextRequest) {
  const motivo = motivoCronAutorizado(req);
  if (!motivo) {
    const bloqueio = respostaNaoAutorizado();
    return NextResponse.json(bloqueio.body, { status: bloqueio.status });
  }
  let body: any = {};
  try { body = await req.json(); } catch { /* body opcional */ }
  const sp = req.nextUrl.searchParams;
  const acao = String(body?.acao ?? sp.get("acao") ?? "tudo");

  try {
    const out: any = { acao, motivo };
    if (acao === "registrar" || acao === "tudo") {
      out.registro = await registrarOportunidadesDoDia({
        date: body?.date ?? sp.get("date") ?? undefined,
      });
    }
    if (acao === "liquidar" || acao === "tudo") {
      out.liquidacao = await liquidarPendentes({ dias: Number(body?.dias ?? sp.get("dias") ?? 10) });
    }
    out.estatisticas = await estatisticas();
    // Faixas de odd + CLV: é o que a tela /desempenho mostra, devolvido aqui
    // para dar para conferir a captura de fechamento sem abrir o banco.
    out.clv = await faixasDeOdd();
    out.cacheLedger = invalidarLedger(acao);
    return NextResponse.json(out);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Falha no track record." }, { status: 502 });
  }
}