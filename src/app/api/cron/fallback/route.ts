/**
 * Cron de manutenção da base de fallback de jogadores.
 *
 *   GET /api/cron/fallback            → import + preenchimento de IDs
 *   GET /api/cron/fallback?acao=import
 *   GET /api/cron/fallback?acao=link
 *
 * Autorização no esquema único do projeto (`lib/cronAuth`):
 *   - Vercel Cron: `Authorization: Bearer $CRON_SECRET`
 *   - Manual: header `x-cron-secret` ou `?secret=` (mesmo $CRON_SECRET)
 *   - Fail-closed: sem CRON_SECRET → 503
 *
 * Por que existe: a base só é útil se o vínculo slot ↔ clube continuar vivo.
 * Time muda de divisão todo ano (Leeds subiu, West Ham caiu) e o id da fonte
 * não muda com isso — mas um clube novo no mapa, ou um id que ficou nulo,
 * ficaria sem plantel até alguém rodar o script à mão. O cron resolve os dois
 * sem sobrescrever vínculo já confirmado (`preencherIdsFaltantes` só toca NULL).
 *
 * Import e link são independentes: se a ESPN estiver fora, o import grava e o
 * relatório diz qual liga falhou; o contrário também vale.
 */
import { NextRequest, NextResponse } from "next/server";
import { cronConfigurado, motivoCronAutorizado, respostaNaoAutorizado } from "@/lib/cronAuth";
import { importarJogadoresBoleiros, preencherIdsFaltantes } from "@/lib/fallbackSync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  if (!cronConfigurado()) {
    const bloqueio = respostaNaoAutorizado();
    return NextResponse.json(bloqueio.body, { status: bloqueio.status });
  }
  const motivo = motivoCronAutorizado(req);
  if (!motivo) return NextResponse.json({ error: "não autorizado" }, { status: 401 });

  const acao = (req.nextUrl.searchParams.get("acao") || "tudo").toLowerCase();
  if (!["tudo", "import", "link"].includes(acao)) {
    return NextResponse.json({ error: "acao inválida (use tudo|import|link)" }, { status: 400 });
  }

  const inicio = Date.now();
  const relatorio: Record<string, unknown> = { acao, motivo };

  if (acao !== "link") {
    try {
      relatorio.import = await importarJogadoresBoleiros();
    } catch (e) {
      relatorio.import = { ok: false, erro: String((e as Error)?.message ?? e).slice(0, 200) };
    }
  }

  if (acao !== "import") {
    try {
      relatorio.link = await preencherIdsFaltantes();
    } catch (e) {
      relatorio.link = { erro: String((e as Error)?.message ?? e).slice(0, 200) };
    }
  }

  relatorio.ms = Date.now() - inicio;
  return NextResponse.json(relatorio, { headers: { "cache-control": "no-store" } });
}
