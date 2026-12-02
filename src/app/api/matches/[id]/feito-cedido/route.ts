import { NextRequest, NextResponse } from "next/server";
import { getTeamHistory } from "@/lib/espn";
import { resumoFeitoCedido, type JogoFeitoCedido } from "@/lib/feitoCedido";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * GET /api/matches/[id]/feito-cedido?league=bra.1&home=<id>&away=<id>
 *
 * Resumo "Feito × Cedido" das métricas principais (escanteios, cartões,
 * finalizações, chutes no gol) para o confronto: o que cada time produz e o que
 * cada time cede, com o lado de vantagem por métrica.
 *
 * CUSTO / COTA: uma leitura de histórico por time (n=10) e cache em memória por
 * `league|home|away` por 10 min — as visitas repetidas não rebatem na ESPN.
 */
const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; body: Record<string, unknown> }>();
const CACHE_MAX = 40;

function guardar(chave: string, body: Record<string, unknown>) {
  if (cache.size >= CACHE_MAX) {
    const antigo = cache.keys().next().value;
    if (antigo) cache.delete(antigo);
  }
  cache.set(chave, { at: Date.now(), body });
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const league = sp.get("league") || "bra.1";
  const home = String(sp.get("home") || "").trim();
  const away = String(sp.get("away") || "").trim();

  if (!home || !away) return NextResponse.json({ error: "Faltam os ids dos dois times." }, { status: 400 });

  const chave = `${league}|${home}|${away}`;
  const hit = cache.get(chave);
  if (hit && Date.now() - hit.at < TTL_MS) {
    return NextResponse.json({ ...hit.body, cache: "hit" });
  }

  try {
    const [casa, fora] = await Promise.all([
      getTeamHistory(league, home, 10).catch(() => null),
      getTeamHistory(league, away, 10).catch(() => null),
    ]);
    if (!casa || !fora) {
      return NextResponse.json({ error: "Histórico recente indisponível na fonte para um dos times." }, { status: 502 });
    }

    const linhas = resumoFeitoCedido(casa.games as JogoFeitoCedido[], fora.games as JogoFeitoCedido[]);

    const body = {
      linhas,
      amostra: { casa: casa.games.length, fora: fora.games.length },
      fonte: "ESPN",
      updatedAt: new Date().toISOString(),
    };
    guardar(chave, body);
    return NextResponse.json({ ...body, cache: "miss" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Falha ao montar feito × cedido.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
