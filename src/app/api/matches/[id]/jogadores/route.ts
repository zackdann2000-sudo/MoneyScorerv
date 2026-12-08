import { NextRequest, NextResponse } from "next/server";
import { getPropsDoTime, montarJogadores, propsDoEspn, PROPS_DISABLED, PROPS_MAX_JOGOS, type PropsTime } from "@/lib/playerProps";
import { getSummaryRaw, matchFromSummary, getLeaders } from "@/lib/espn";
import { rankingsComFormula } from "@/lib/propsVisiveis";
import { extrairLideres, tagsDoJogador } from "@/lib/ligaLeaders";
import { getUser } from "@/lib/auth";
import { rateLimit, clientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * GET /api/matches/[id]/jogadores?league=bra.1&home=Flamengo&away=Palmeiras
 *
 * Top 3 de cada mercado individual COM a fórmula visível — o payload do modal
 * "Ver Top Jogadores" do Raio-X Tático.
 *
 * Cota: só conta ativa/admin pode liberar a API paga (`permitirApi`). Conta
 * anônima ou sem VIP recebe o que existe em CACHE + o elenco grátis do ESPN;
 * nunca uma coleta paga disfarçada.
 *
 * Mercado que a fonte não publicou NÃO desaparece: volta em `indisponiveis`
 * com o motivo, e o modal lista o nome em vez de abrir uma tabela vazia.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const sp = req.nextUrl.searchParams;

  const limite = await rateLimit("jogadores:ip", clientIp(req), { limit: 30, windowSec: 3600 });
  if (!limite.ok) {
    return NextResponse.json(
      { error: "Muitas requisições. Tente novamente mais tarde." },
      { status: 429, headers: { "Retry-After": String(limite.retryAfterSec) } },
    );
  }

  const league = sp.get("league") || "bra.1";
  const home = String(sp.get("home") || "").trim();
  const away = String(sp.get("away") || "").trim();
  const n = Math.max(3, Math.min(5, Number(sp.get("n") || 3) || 3));

  if (!home || !away) {
    return NextResponse.json({ error: "Informe os nomes dos dois times (home/away)." }, { status: 400 });
  }
  if (PROPS_DISABLED) {
    return NextResponse.json({ mercados: [], indisponiveis: [], desativado: true, motivo: "PLAYER_PROPS_DISABLED=1" });
  }

  try {
    const user = await getUser().catch(() => null);
    const vip = !!user && (user.isAdmin || user.access.active);

    const [casaPaga, foraPaga] = await Promise.all([
      getPropsDoTime(home, { permitirApi: vip }),
      getPropsDoTime(away, { permitirApi: vip }),
    ]);

    let casa: PropsTime | null = casaPaga;
    let fora: PropsTime | null = foraPaga;
    if (!casa?.jogadores?.length || !fora?.jogadores?.length) {
      const sm = await getSummaryRaw(league, id, "in").catch(() => null);
      const m = sm ? matchFromSummary(sm, league, id) : null;
      if (m?.home?.id && m?.away?.id) {
        const [casaEspn, foraEspn] = await Promise.all([
          !casa?.jogadores?.length ? propsDoEspn(league, m.home.id, home) : null,
          !fora?.jogadores?.length ? propsDoEspn(league, m.away.id, away) : null,
        ]);
        if (casaEspn) casa = casaEspn;
        if (foraEspn) fora = foraEspn;
      }
    }

    const jogadores = montarJogadores(casa, fora);
    if (!jogadores.length) {
      return NextResponse.json({
        mercados: [],
        indisponiveis: [],
        motivo: "Nenhuma estatística individual dos últimos jogos destes times nas fontes consultadas.",
        semDados: true,
        fontes: { casa: casa?.fonte ?? null, fora: fora?.fonte ?? null },
        amostra: { casa: casa?.sample ?? 0, fora: fora?.sample ?? 0, maxJogos: PROPS_MAX_JOGOS },
      });
    }

    const lideres = await getLeaders(league)
      .then((r) => extrairLideres(r?.stats))
      .catch(() => null);

    const { mercados, indisponiveis } = rankingsComFormula(jogadores, {
      n,
      tagsDe: (j) => tagsDoJogador(lideres, { id: j.id.replace(/^(home|away)-/, ""), nome: j.nome }),
    });

    return NextResponse.json({
      mercados,
      indisponiveis,
      fontes: { casa: casa?.fonte ?? null, fora: fora?.fonte ?? null },
      amostra: { casa: casa?.sample ?? 0, fora: fora?.sample ?? 0, maxJogos: PROPS_MAX_JOGOS },
      semDados: mercados.length === 0,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Falha ao montar o ranking de jogadores." }, { status: 502 });
  }
}
