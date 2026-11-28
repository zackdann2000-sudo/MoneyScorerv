import { NextRequest, NextResponse } from "next/server";
import { getSummaryRaw, matchFromSummary, normEvents, normStats, normLineups, normH2H, normForm, normOdds } from "@/lib/espn";
import { getUser } from "@/lib/auth";
import { attachStrategies } from "@/lib/listStrategy";
import { oddsDoJogoComFallback } from "@/lib/providers";
import { elencoBaseDoTimeDaPartida } from "@/lib/fallbackPlayersDb";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const league = req.nextUrl.searchParams.get("league") || "bra.1";
  try {
    const sm = await getSummaryRaw(league, id, "in");
    if (!sm?.header) return NextResponse.json({ error: "Partida não encontrada nesta liga." }, { status: 404 });
    const match = matchFromSummary(sm, league, id);
    const [enriched] = await attachStrategies([match]).catch(() => [{ ...match, strategy: null }]);
    const user = await getUser();
    const vip = !!user && (user.isAdmin || user.access.active);
    const lineups = normLineups(sm, match.home.id);
    /* Fallback (arquivo Boleiros v6): SÓ quando a ESPN não publicou a escalação
       dos dois times. Nunca substitui escalação oficial e nunca sai para free —
       o gate de VIP vale aqui também. Falha de banco devolve null, não 502. */
    let squadFallback: { home: Awaited<ReturnType<typeof elencoBaseDoTimeDaPartida>>; away: Awaited<ReturnType<typeof elencoBaseDoTimeDaPartida>>; source: string } | null = null;
    if (vip && !lineups.official) {
      const [casa, fora] = await Promise.all([
        elencoBaseDoTimeDaPartida({ teamName: match.home.name, externalTeamId: match.home.id }).catch(() => null),
        elencoBaseDoTimeDaPartida({ teamName: match.away.name, externalTeamId: match.away.id }).catch(() => null),
      ]);
      if (casa || fora) squadFallback = { home: casa, away: fora, source: "boleiros_v6" };
    }
    const commentary = (sm?.commentary?.items || []).slice(-20).map((c: any) => ({ minute: c?.time?.displayValue || "", text: c?.text || "" })).reverse();
    const officials = (sm?.gameInfo?.officials || []).map((o: any) => ({ name: o?.displayName || o?.fullName || "", role: o?.position?.displayName || "Árbitro", photo: o?.headshot?.href || "" }));
    /* Odds: API-Football (se casar por nome+data) → ESPN. Não falha a página. */
    const espnOdds = normOdds(sm);
    let odds = espnOdds;
    let oddsSource = espnOdds ? "ESPN" : "indisponível";
    let oddsAttempts: any[] = [];
    try {
      const r = await oddsDoJogoComFallback(match.home.name, match.away.name, match.date, espnOdds);
      odds = r.odds;
      oddsSource = r.source;
      oddsAttempts = r.attempts;
    } catch {}
    return NextResponse.json({
match: enriched, strategy: enriched.strategy,
      events: normEvents(sm, match.home.id, match.away.id),
      stats: normStats(sm, match.home.id),
      lineups: vip ? lineups : { ...lineups, home: lineups.home ? { ...lineups.home, xi: [], bench: [] } : null, away: lineups.away ? { ...lineups.away, xi: [], bench: [] } : null },
      hasLineups: lineups.official,
      squadFallback,
      vip,
      form: normForm(sm, match.home.id),
      h2h: normH2H(sm),
      odds,
      oddsSource,
      oddsAttempts,
      officials,
      commentary,
      venue: sm?.gameInfo?.venue?.fullName || match.venue || "",
      source: "ESPN", updatedAt: new Date().toISOString(),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Falha ao buscar detalhes." }, { status: 502 });
  }
}