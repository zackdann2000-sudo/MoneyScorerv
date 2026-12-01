import { NextRequest, NextResponse } from "next/server";
import { todayYmd } from "@/lib/espn";
import { carregarDia } from "@/lib/matchesLista";

export const dynamic = "force-dynamic";

/**
 * Grade do dia em JSON.
 *
 * O pipeline vive em `@/lib/matchesLista` porque o SSR de `/jogos` (server
 * component) usa a MESMA função. Esta rota é hoje o polling do cliente e a
 * porta para integrações — se ela tivesse a própria cópia, o HTML do SSR e o
 * primeiro refresh do cliente poderiam discordar.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const dia = (sp.get("date") || todayYmd()).replace(/\D/g, "").slice(0, 8);
  const leagues = sp.get("leagues")?.split(",").filter(Boolean);
  const liveOnly = sp.get("live") === "1";

  const payload = await carregarDia(dia, { liveOnly, leagues, alertar: true });
  return NextResponse.json(payload);
}
