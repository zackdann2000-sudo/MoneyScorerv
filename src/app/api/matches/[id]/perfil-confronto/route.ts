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
import { runModel } from "@/lib/model";
import { ancorasPinnaclePorEspnId, MAPA_ANCORA_VALOR, type AncoraMapa } from "@/lib/oddsPinnacle";
import { chaveAncora } from "@/lib/comboBuilder";
import { mercadosComEdge, NOTA_METODO, type ProbsModelo } from "@/lib/edgeReal";
import { analiseH2H } from "@/lib/h2hEngine";
import {
  historicoDoConfronto,
  metaAmostra,
  type HistoricoCarregado,
} from "@/lib/tendenciasFonte";
import { calendarioProximoPorEspnId } from "@/lib/hub/queries";
import { ajusteDeRotacao, calcularRiscoRotacao } from "@/lib/riscoRotacao";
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

    /* H2H normalizado UMA vez: o motor do Daniel Tips confirma os mercados de
       gol com ele e o bloco "o que mais acontece no confronto" sai do mesmo
       objeto — duas leituras do mesmo confronto não podem divergir. */
    const h2h = normH2H(sm);
    const h2hInsights = analiseH2H(
      (h2h.games || []).map((g: any) => ({
        golsCasa: Number(g.homeScore),
        golsFora: Number(g.awayScore),
        data: g.date,
      })),
    );

    /*
     * EDGE REAL (VS Mercado).
     *
     * O modelo roda sobre o histórico que JÁ está carregado (cache de 12h) e a
     * odd vem do Hub (Pinnacle). Nenhuma chamada nova de fornecedor esportivo:
     * o único custo extra é a leitura de `hub_bookmaker_odd`.
     *
     * Sem odd da Pinnacle o mercado não entra (`mercadosComEdge` filtra) e sem
     * modelo (histórico curto) a lista vem vazia — a UI diz "sem referência",
     * nunca mostra 0% de edge.
     */
    /*
     * RISCO DE ROTAÇÃO (trap game).
     *
     * O calendário vem do `hub_fixture` (cache do banco). O ajuste entra no
     * MESMO runModel que gera o edge — assim “VS Mercado” e o selo do card não
     * podem divergir. Sem calendário sincronizado, os dois lados ficam em
     * `semRisco()` e nada muda.
     */
    const calendario = await calendarioProximoPorEspnId(id).catch(() => null);
    const fixtureAtual = {
      data: calendario?.dataJogo ?? new Date(m.date),
      competicao: m.leagueName || league,
      fase: calendario?.faseAtual ?? null,
    };
    const ajusteRot = ajusteDeRotacao(
      calcularRiscoRotacao(fixtureAtual, calendario?.casa ?? []),
      calcularRiscoRotacao(fixtureAtual, calendario?.fora ?? []),
    );

    const probs = (() => {
      try {
        const a = runModel(
          m.home.name,
          m.away.name,
          [...hist.casa.jogos],
          [...hist.fora.jogos],
          2.65,
          normH2H(sm),
          null,
          undefined,
          ajusteRot,
        );
        return a.status === "ok" && a.probs ? (a.probs as ProbsModelo) : null;
      } catch {
        return null;
      }
    })();

    const ancoras: AncoraMapa = await ancorasPinnaclePorEspnId(id).catch((): AncoraMapa => ({}));
    const oddDe = (mercadoId: keyof typeof MAPA_ANCORA_VALOR): number | null => {
      const alvo = MAPA_ANCORA_VALOR[mercadoId];
      if (!alvo) return null;
      const v = ancoras[chaveAncora(alvo.market, alvo.selection)];
      return Number.isFinite(v) && v > 1.01 ? v : null;
    };
    const odds: Partial<Record<keyof ProbsModelo, number | null>> = {
      home: oddDe("home"),
      draw: oddDe("draw"),
      away: oddDe("away"),
      over25: oddDe("over25"),
      btts: oddDe("btts"),
    };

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
      /** Modelo × Pinnacle, mercado a mercado. `mercados: []` = sem referência. */
      edge: {
        mercados: mercadosComEdge(probs, odds),
        fonteOdd: "Pinnacle",
        nota: NOTA_METODO,
        modelo: probs ? "dc-poisson-1.0" : null,
      },
      /**
       * Matchup Engine (Daniel Tips Score). Sai da MESMA carga de histórico do
       * Raio-X — nenhuma chamada extra de fornecedor. Quando um time não tem
       * 5 jogos, o mercado simplesmente não aparece (`top` pode vir `null`).
       */
      matchup: {
        ...danielTipsScore({
          casa: hist.casa.jogos,
          fora: hist.fora.jogos,
          h2h: h2h.games,
        }),
        melhor: {
          casa: melhorApostaDoTime(hist.casa.jogos, JANELA_PADRAO, "casa"),
          fora: melhorApostaDoTime(hist.fora.jogos, JANELA_PADRAO, "fora"),
        },
      },
      /**
       * O QUE MAIS ACONTECE NO CONFRONTO — as 3 métricas mais frequentes nos
       * últimos 10 confrontos diretos (`lib/h2hEngine`). `null` = H2H curto
       * demais para publicar, e a seção de baixo do card não é desenhada.
       */
      h2h: h2hInsights,
      /** Resumo do confronto (placar comum, médias) — só quando existe. */
      h2hJogos: h2h.games?.length ?? 0,
      /** Risco de rotação (trap game): `null` quando nenhum dos dois lados rotaciona. */
      rotacao: ajusteRot.aviso ? ajusteRot : null,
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
