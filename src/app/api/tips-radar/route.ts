import { NextRequest, NextResponse } from "next/server";
import { getAllMatches, getTeamHistory, todayYmd, LEAGUES } from "@/lib/espn";
import { filtroLigasPrincipais } from "@/lib/mainLeagues";
import {
  MERCADOS_TIPS,
  mercadoPorId,
  avaliarMercado,
  evPct,
  ANCORA_MERCADO,
  AVISO_1T,
  montarHt,
  type JogoRadar,
} from "@/lib/tipsRadar";
import { ancorasPinnaclePorEspnId } from "@/lib/oddsPinnacle";
import { halvesPorEspnIds, halvesTemDados } from "@/lib/hub/halvesQueries";

export const dynamic = "force-dynamic";

/**
 * TIPS RADAR — scanner de mercados por probabilidade do modelo.
 *
 * GET  → catálogo de mercados (com `disponivel`) + ligas de elite.
 * POST → para o mercado escolhido, varre os jogos do dia nas 18 ligas e devolve
 *        os que batem a probabilidade mínima.
 *
 * Regras:
 *   • Só ligas do catálogo (`filtroLigasPrincipais`) — as mesmas 18 de elite.
 *   • EV só com a âncora da Pinnacle (`ANCORA_MERCADO`); sem cotação, sem EV.
 *   • Mercado sem base histórica (`disponivel: false`) responde `indisponivel`
 *     — nunca inventa probabilidade.
 *   • Varredura limitada (`maxJogos`) para caber na memória do Termux.
 */

const MAX_JOGOS_CAP = 12;
const PROB_MIN = 0.5;

export async function GET() {
  /* Cache de 1º tempo aquecido? Decide se os mercados de período entram
     ATIVOS ("aquecido: true") ou com o aviso de aquecimento pendente. */
  const temHalves = await halvesTemDados().catch(() => false);
  return NextResponse.json({
    mercados: MERCADOS_TIPS.map(({ id, categoria, rotulo, detalhe, escopo, lado, linha, disponivel, motivo, ht }) => ({
      id, categoria, rotulo, detalhe, escopo, lado: lado ?? null, linha, disponivel, motivo: motivo ?? null,
      ht: !!ht, aquecido: ht ? temHalves : true,
    })),
    ligas: LEAGUES.map((l) => ({ code: l.code, name: l.name, flag: l.flag, country: l.country })),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const date = String(body.date || todayYmd()).replace(/-/g, "");
    const liga = String(body.liga || "all");
    const mercadoId = String(body.mercado || "over15_jogo");
    const minProb = Math.min(0.98, Math.max(PROB_MIN, Number(body.minProb ?? 0.7)));
    const maxJogos = Math.min(MAX_JOGOS_CAP, Math.max(1, Number(body.maxJogos ?? 8)));

    const mercado = mercadoPorId(mercadoId);
    if (!mercado) return NextResponse.json({ error: "Mercado inválido." }, { status: 400 });
    if (!mercado.disponivel) {
      return NextResponse.json({
        indisponivel: true,
        motivo: mercado.motivo ?? "Sem base histórica para este mercado.",
        mercado: { id: mercado.id, rotulo: mercado.rotulo, categoria: mercado.categoria },
        resultados: [],
      });
    }

    let jogos = await getAllMatches(date, liga === "all" ? undefined : [liga]);
    jogos = jogos.filter((m) => m.state !== "post");
    if (liga === "all") jogos = jogos.filter(filtroLigasPrincipais);
    const scanned = jogos.length;
    jogos = jogos.slice(0, maxJogos);

    const ancora = ANCORA_MERCADO[mercado.id];
    const resultados: unknown[] = [];

    await Promise.all(jogos.map(async (m) => {
      const [h, a] = await Promise.all([
        getTeamHistory(m.league, m.home.id, 10).catch(() => null),
        getTeamHistory(m.league, m.away.id, 10).catch(() => null),
      ]);
      if (!h || !a) return;

      /* Mercados de 1º tempo: enriquece cada jogo do histórico com o recorte
         do cache (`match_halves_cache`), do ponto de vista do time. Jogo sem
         linha no cache fica com `ht: null` e cai fora da amostra — sem inventar. */
      let hGames = h.games as JogoRadar[];
      let aGames = a.games as JogoRadar[];
      if (mercado.ht) {
        const ids = [...h.games.map((g) => g.id), ...a.games.map((g) => g.id)];
        const mapa = await halvesPorEspnIds(ids);
        const com1T = (games: typeof h.games): JogoRadar[] =>
          (games as unknown as (JogoRadar & { id: string })[]).map((g) => ({
            ...g,
            ht: montarHt(mapa.get(g.id)?.firstHalf ?? null, g.home === true),
          }));
        hGames = com1T(h.games);
        aGames = com1T(a.games);
      }

      const res = avaliarMercado(mercado, hGames, aGames);
      if (res.semDados || res.prob == null || res.prob < minProb) return;

      let oddAncora: number | null = null;
      let ev: number | null = null;
      if (ancora) {
        const mapa = await ancorasPinnaclePorEspnId(m.id).catch(() => ({} as Record<string, number>));
        const odd = mapa[`${ancora.market}|${ancora.selection}`];
        if (Number.isFinite(odd) && odd > 1.01) {
          oddAncora = odd;
          ev = evPct(res.prob, odd);
        }
      }

      const time = mercado.escopo === "time" || mercado.escopo === "modelo"
        ? mercado.lado === "fora" ? m.away : m.home
        : null;

      resultados.push({
        match: {
          id: m.id, league: m.league, leagueName: m.leagueName, flag: m.flag, country: m.country,
          date: m.date, state: m.state, home: m.home, away: m.away,
        },
        time: time ? { id: time.id, name: time.name, logo: time.logo, lado: mercado.lado } : null,
        prob: Math.round(res.prob * 100),
        acertos: res.acertos,
        amostra: res.amostra,
        media: res.media,
        serie: res.serie,
        base: res.base,
        oddAncora,
        ev,
      });
    }));

    (resultados as { prob: number; ev: number | null }[]).sort(
      (x, y) => y.prob - x.prob || (y.ev ?? -999) - (x.ev ?? -999),
    );

    return NextResponse.json({
      mercado: { id: mercado.id, rotulo: mercado.rotulo, categoria: mercado.categoria, lado: mercado.lado ?? null, escopo: mercado.escopo },
      scanned,
      analisados: jogos.length,
      resultados,
      aviso: mercado.ht && resultados.length === 0 ? AVISO_1T : null,
      fonte: "ESPN",
      updatedAt: new Date().toISOString(),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Falha na varredura.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
