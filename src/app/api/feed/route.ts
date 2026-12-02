import { NextRequest, NextResponse } from "next/server";
import { analisarOportunidades } from "@/lib/opportunitiesEngine";
import { dadosBankers } from "@/lib/bankersLedger";
import {
  deValueBet,
  deTipsRadar,
  deBankers,
  aplicarFiltro,
  normalizarFiltro,
  type FeedItem,
} from "@/lib/feedUnificado";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * GET /api/feed?date=YYYY-MM-DD&filtro=melhor_do_dia|top_confianca|top_valor|top_score
 *
 * Vitrine única das oportunidades do dia, juntando ValueBet + Tips Radar +
 * Bankers num shape só (`FeedItem`) e aplicando o filtro escolhido.
 *
 * CUSTO / COTA (regra crítica): o ValueBet é o único passo caro (histórico ESPN
 * dos times). Por isso a resposta é cacheada em memória por `date|filtro` por
 * 10 min — a segunda visita e as trocas de filtro do mesmo dia não batem na
 * fonte de novo. `maxXgApi: 0` garante zero chamada paga de xG.
 */
const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; body: Record<string, unknown> }>();
const CACHE_MAX = 24;

function guardar(chave: string, body: Record<string, unknown>) {
  if (cache.size >= CACHE_MAX) {
    const maisAntigo = cache.keys().next().value;
    if (maisAntigo) cache.delete(maisAntigo);
  }
  cache.set(chave, { at: Date.now(), body });
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const date = sp.get("date") || undefined;
  const filtro = normalizarFiltro(sp.get("filtro"));
  const chave = `${date || "hoje"}|${filtro}`;

  const hit = cache.get(chave);
  if (hit && Date.now() - hit.at < TTL_MS) {
    return NextResponse.json({ ...hit.body, cache: "hit" });
  }

  try {
    const [op, bank] = await Promise.all([
      analisarOportunidades({ date, limit: 60, minProb: 0.65, maxMatches: 8, principais: true, maxXgApi: 0 }),
      dadosBankers({ hoje: date, limite: 40 }).catch(() => ({ hoje: [] as never[] })),
    ]);

    const itens: FeedItem[] = [
      ...deValueBet(op.oportunidades),
      ...deTipsRadar(op.analisados),
      ...deBankers(bank.hoje ?? []),
    ];
    const filtrados = aplicarFiltro(itens, filtro);

    const body = {
      itens: filtrados,
      total: filtrados.length,
      universo: itens.length,
      filtro,
      fonte: "ValueBet + Tips Radar + Bankers",
      geradoEm: new Date().toISOString(),
    };
    guardar(chave, body);
    return NextResponse.json({ ...body, cache: "miss" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Falha ao montar o feed.";
    return NextResponse.json(
      { error: msg, itens: [], total: 0, universo: 0, filtro },
      { status: 502 },
    );
  }
}
