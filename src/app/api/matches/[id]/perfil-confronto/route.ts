/**
 * GET /api/matches/[id]/perfil-confronto
 *
 * Raio-X Tático: médias dos últimos 10 jogos de CADA time, por métrica, com o
 * painel já agrupado (Ataque / Defesa / Disciplina) e as barras comparativas.
 *
 * A conta é feita em `lib/perfilConfronto.ts` (puro). Aqui só se carrega o
 * histórico e se resolve a PROCEDÊNCIA de cada conjunto:
 *
 *   • `historicoDoConfronto` lê o cache `team_history_cache` (12h). Cota zero no
 *     caso normal — só a primeira visita a um time paga as chamadas de ESPN.
 *   • O rótulo de cada conjunto vem do que está gravado na linha do cache, então
 *     a UI consegue dizer "Fonte: ESPN" em vez de fingir que todas as APIs
 *     entregaram a mesma coisa.
 *
 * Regra de ouro: métrica que nenhum fornecedor publicou chega como `null` e a
 * tela escreve "Indisponível". Nada de zero inventado.
 */
import { NextRequest, NextResponse } from "next/server";
import { getSummaryRaw, matchFromSummary, normH2H } from "@/lib/espn";
import { rateLimit, clientIp } from "@/lib/rateLimit";
import { danielTipsScore, melhorApostaDoTime } from "@/lib/danielTipsScore";
import {
  historicoDoConfronto,
  metaAmostra,
  type HistoricoCarregado,
} from "@/lib/tendenciasFonte";
import {
  JANELA_PADRAO,
  NOME_FONTE,
  perfilDoConfronto,
  type ConjuntoHistorico,
  type FonteId,
} from "@/lib/perfilConfronto";

export const dynamic = "force-dynamic";

/** Rótulo gravado no cache ("ESPN", "Sportmonks", …) → id da cascata. */
function fonteDoRotulo(rotulo: string): FonteId {
  const r = String(rotulo || "").toLowerCase();
  if (r.includes("sportmonks")) return "sportmonks";
  if (r.includes("api-football") || r.includes("api football")) return "api-football";
  if (r.includes("bzzoiro")) return "bzzoiro";
  if (r.includes("football-data") || r.includes("footballdata")) return "footballdata";
  return "espn";
}

/** Conjunto de jogos de um lado, marcado com quem entregou. */
function conjunto(h: HistoricoCarregado): ConjuntoHistorico[] {
  if (!h.jogos.length) return [];
  return [{ fonte: fonteDoRotulo(h.source), jogos: h.jogos }];
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const league = req.nextUrl.searchParams.get("league") || "bra.1";

  const gate = await rateLimit("perfil-confronto", clientIp(req), { limit: 60, windowSec: 300 });
  if (!gate.ok) {
    return NextResponse.json({ error: "Muitas consultas. Aguarde um instante." }, { status: 429 });
  }

  try {
    const sm = await getSummaryRaw(league, id, "in");
    if (!sm?.header) {
      return NextResponse.json({ error: "Partida não encontrada nesta liga." }, { status: 404 });
    }
    const m = matchFromSummary(sm, league, id);

    const hist = await historicoDoConfronto(league, m.home, m.away, JANELA_PADRAO);
    const perfil = perfilDoConfronto(
      { casa: conjunto(hist.casa), fora: conjunto(hist.fora) },
      JANELA_PADRAO,
    );

    return NextResponse.json({
      match: {
        id: m.id,
        league: m.league,
        home: m.home,
        away: m.away,
        date: m.date,
        state: m.state,
      },
      perfil,
      /**
       * Matchup Engine (Daniel Tips Score). Sai da MESMA carga de histórico do
       * Raio-X — nenhuma chamada extra de fornecedor. Quando um time não tem
       * 5 jogos, o mercado simplesmente não aparece (`top` pode vir `null`).
       */
      matchup: {
        ...danielTipsScore({
          casa: hist.casa.jogos,
          fora: hist.fora.jogos,
          h2h: normH2H(sm).games,
        }),
        melhor: {
          casa: melhorApostaDoTime(hist.casa.jogos),
          fora: melhorApostaDoTime(hist.fora.jogos),
        },
      },
      /** De onde veio cada lado e há quanto tempo — o selo de procedência. */
      fontes: { casa: metaAmostra(hist.casa), fora: metaAmostra(hist.fora) },
      nomesFonte: NOME_FONTE,
      updatedAt: new Date().toISOString(),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "erro desconhecido";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
