import { NextRequest, NextResponse } from "next/server";
import { getPropsDoTime, montarJogadores, propsDoEspn, PROPS_DISABLED, PROPS_MAX_JOGOS, type PropsTime } from "@/lib/playerProps";
import { getLeaders, getSummaryRaw, matchFromSummary } from "@/lib/espn";
import { montarCards } from "@/lib/playerPropsEngine";
import { anexarFormula } from "@/lib/propsVisiveis";
import { extrairLideres, tagsDoJogador } from "@/lib/ligaLeaders";
import { resumoH2HProps } from "@/lib/h2hPropsSummary";
import { buscarPerfil, seloDoProp } from "@/lib/fbref";
import { getUser } from "@/lib/auth";
import { rateLimit, clientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * GET /api/matches/[id]/props?league=bra.1&home=Flamengo&away=Palmeiras
 *
 * Cards de Player Props por mercado (Top 3) + resumo H2H dos últimos 5 jogos.
 * Cache-first: cada time fica 24h em `player_props_cache`; sem cache, a
 * primeira visita gasta ~N jogos por time na API-Football.
 *
 * Se a fonte paga não entregar (conta suspensa, cota estourada, plano sem
 * `/fixtures/players`), cada lado cai para o elenco do ESPN — dado grátis, sem
 * login, do mesmo resumo que as outras abas já leem.
 *
 * `?api=0` força modo somente-cache (e desliga só a cota paga; o ESPN segue).
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const sp = req.nextUrl.searchParams;

  // 1) Gate VIP: props gastam cota paga, então só conta ativa/admin.
  const user = await getUser().catch(() => null);
  if (!user || !(user.isAdmin || user.access.active)) {
    return NextResponse.json(
      { locked: true, error: "Conteúdo VIP. Entre com uma conta ativa para ver os props." },
      { status: user ? 402 : 403 },
    );
  }

  // 2) Rate limit por IP (20/h) — barra enumeração de jogos.
  const limite = await rateLimit("props:ip", clientIp(req), { limit: 20, windowSec: 3600 });
  if (!limite.ok) {
    return NextResponse.json(
      { locked: true, error: "Muitas requisições. Tente novamente mais tarde." },
      { status: 429, headers: { "Retry-After": String(limite.retryAfterSec) } },
    );
  }

  const league = sp.get("league") || "bra.1";
  const home = String(sp.get("home") || "").trim();
  const away = String(sp.get("away") || "").trim();
  const permitirApi = sp.get("api") !== "0";

  if (!home || !away) {
    return NextResponse.json({ error: "Informe os nomes dos dois times (home/away)." }, { status: 400 });
  }
  if (PROPS_DISABLED) {
    return NextResponse.json({ cards: [], h2h: null, desativado: true, motivo: "PLAYER_PROPS_DISABLED=1" });
  }

  try {
    const [casaPaga, foraPaga, h2h] = await Promise.all([
      getPropsDoTime(home, { permitirApi }),
      getPropsDoTime(away, { permitirApi }),
      resumoH2HProps(league, id, home, away),
    ]);

    /* Fallback grátis: quem ficou sem jogador vai para o elenco do ESPN.
       Resolvemos os ids de time pelo próprio resumo da partida — a rota só
       recebe nomes, e nome não vira id confiável. */
    let casa: PropsTime | null = casaPaga;
    let fora: PropsTime | null = foraPaga;
    let motivoEspn: string | null = null;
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
      } else {
        motivoEspn = "A ESPN não devolveu os times desta partida para buscar o elenco.";
      }
    }

    const jogadores = montarJogadores(casa, fora);
    /* Dados avançados do FBref (temporada 24/25, Opta): xG, xAG e passes
       progressivos por 90. Sem pareamento de nome, o jogador volta `null` e o
       cálculo segue exatamente como antes — nenhum número é estimado no lugar. */
    const cardsBrutos = montarCards(jogadores, {}, 3, (j) => {
      const perfil = buscarPerfil(j.nome, j.posicao);
      if (!perfil) return null;
      return {
        xgJogadorJogo: perfil.xg90,
        xagJogadorJogo: perfil.xag90,
        progPasses90: perfil.progPasses90,
      };
    });
    const temEspn = casa?.fonte === "espn" || fora?.fonte === "espn";

    /* Selos de ranking na liga. `getLeaders` é endpoint GRÁTIS da ESPN (o mesmo
       da aba de jogadores): quando ele responde, o card ganha a tag; quando não,
       `lideres` fica vazio e nenhum selo é inventado. */
    const lideres = await getLeaders(league)
      .then((r) => extrairLideres(r?.stats))
      .catch(() => null);
    const { indisponiveis, cards: cardsComFormula } = anexarFormula(cardsBrutos, jogadores, {
      tagsDe: (j) => tagsDoJogador(lideres, { id: j.id.replace(/^(home|away)-/, ""), nome: j.nome }),
    });

    /* Selo de percentil (ex.: "Top 10% xAG") — só nos mercados em que o FBref
       publica a métrica correspondente e só acima do piso de `PERCENTIL_MINIMO_SELO`.
       Fora disso `percentil` é `null` e a UI não desenha nada. */
    const cards = cardsComFormula.map((c) => ({
      ...c,
      top: c.top.map((p) => ({ ...p, percentil: seloDoProp(p.nome, p.stat, p.posicao) })),
    }));

    return NextResponse.json({
      cards,
      /* Mercados que a fonte NÃO publicou: a UI desenha o card apagado com
         "Indisponível na fonte" em vez de sumir sem explicação. */
      indisponiveis,
      h2h,
      amostra: {
        casa: casa?.sample ?? 0,
        fora: fora?.sample ?? 0,
        maxJogos: PROPS_MAX_JOGOS,
        temporadaCasa: casa?.season ?? null,
        temporadaFora: fora?.season ?? null,
      },
      fontes: { casa: casa?.fonte ?? null, fora: fora?.fonte ?? null },
      /* Honestidade: sem dado de nenhum lado, o motivo aparece na tela. */
      motivo: cards.length
        ? null
        : motivoEspn ||
          "Sem estatística individual para estes times: nem a fonte paga nem o ESPN publicaram os jogos recentes.",
      aviso: temEspn
        ? "Estatística individual do ESPN (finalizações, chutes no gol, gols, assistências, cartões e defesas). Passes não são publicados por atleta nessa fonte."
        : null,
      semDados: cards.length === 0,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Falha ao montar props." }, { status: 502 });
  }
}