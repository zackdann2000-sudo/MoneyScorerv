import { NextRequest, NextResponse } from "next/server";
import { getTeamHistory, type HistGame } from "@/lib/espn";
import { getUser } from "@/lib/auth";
import { rateLimit, clientIp } from "@/lib/rateLimit";
import { calcularMelhorLinha, LINHAS_POR_MERCADO } from "@/lib/bestLine";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * GET /api/matches/[id]/best-line?league=bra.1&home=<id>&away=<id>&mercado=corners&escopo=casa
 *
 * "Melhor Linha" (estilo PropsBR): a partir dos últimos 20 jogos REAIS do time
 * analisado, devolve a projeção (média), a melhor linha de Over (a maior que
 * mantém o máximo de acertos), o gráfico dos 10 últimos e as taxas H2H · L5 ·
 * L10 · L20 — sempre sobre a linha escolhida.
 *
 * Economia de chamadas: o H2H sai do PRÓPRIO histórico do time (filtro por
 * `opp.id === adversário`), então a rota faz só 1 busca de histórico (n=20) e
 * zero requisição extra para confronto direto.
 *
 * Sem 3 jogos com dado em uma janela, a taxa correspondente volta
 * `indisponivel: true` ("Amostra insuficiente") — nunca um número inventado.
 *
 * Acesso: mesmo gate VIP e rate limit de `/markets` (conteúdo do produto).
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  const league = sp.get("league") || "bra.1";
  const home = String(sp.get("home") || "").trim();
  const away = String(sp.get("away") || "").trim();
  const mercado = String(sp.get("mercado") || "corners").trim();
  const escopo = sp.get("escopo") === "fora" ? "fora" : "casa";

  // 1) Gate VIP.
  const user = await getUser().catch(() => null);
  if (!user || !(user.isAdmin || user.access.active)) {
    return NextResponse.json(
      { locked: true, error: "Conteúdo VIP. Entre com uma conta ativa para ver a melhor linha deste jogo." },
      { status: user ? 402 : 403 },
    );
  }

  // 2) Rate limit por IP (protege a cota de ESPN de enumeração).
  const limite = await rateLimit("best-line:ip", clientIp(req), { limit: 40, windowSec: 3600 });
  if (!limite.ok) {
    return NextResponse.json(
      { locked: true, error: "Muitas requisições. Tente novamente mais tarde." },
      { status: 429, headers: { "Retry-After": String(limite.retryAfterSec) } },
    );
  }

  const linhas = LINHAS_POR_MERCADO[mercado];
  if (!linhas) {
    return NextResponse.json({ error: "Mercado inválido para a melhor linha." }, { status: 400 });
  }
  if (!home || !away) {
    return NextResponse.json({ error: "Faltam os ids dos dois times." }, { status: 400 });
  }

  const teamId = escopo === "fora" ? away : home;
  const oppId = escopo === "fora" ? home : away;

  try {
    // Time analisado (n=20 para L20) + adversário (n=10, só para DvP/Defesas Alvo).
    const [hist, oppHist] = await Promise.all([
      getTeamHistory(league, teamId, 20).catch(() => null),
      getTeamHistory(league, oppId, 10).catch(() => null),
    ]);
    if (!hist) {
      return NextResponse.json({ error: "Histórico recente indisponível na fonte para este time." }, { status: 502 });
    }

    const extrair = extratorDoMercado(mercado);
    const cedido = extratorCedido(mercado);
    const games: HistGame[] = hist.games;

    // Série do time (mais recente primeiro) — `map` preserva a ordem.
    const serie = games.map(extrair).filter((v): v is number => v != null);
    // H2H: os jogos deste time contra o adversário.
    const h2h = games.filter((g) => g.opp.id === oppId).map(extrair).filter((v): v is number => v != null);
    // DvP (Defesas Alvo): o que o adversário cede na métrica, a partir do histórico dele.
    const dvpSerie = (oppHist?.games ?? []).map(cedido).filter((v): v is number => v != null);

    // Feito × Cedido: nos jogos do PRÓPRIO time, `feito` é o que ele produziu e
    // `cedido` é o que o adversário produziu na mesma partida (opp.*). Últimos 10
    // jogos com dado, em ordem cronológica (antigo → recente) para o gráfico.
    const cedidoNoJogo = extratorCedidoNoJogo(mercado);
    const jogos = games
      .map((g) => ({ g, feito: extrair(g) }))
      .filter((x): x is { g: HistGame; feito: number } => x.feito != null)
      .slice(0, 10)
      .reverse()
      .map(({ g, feito }) => ({
        data: g.date,
        adv: g.opp.short || g.opp.name,
        casa: g.home,
        feito,
        cedido: cedidoNoJogo(g),
      }));

    const melhor = calcularMelhorLinha({
      serie,
      h2h,
      dvpSerie,
      linhas,
      matchup: `${escopo === "fora" ? "fora" : "casa"}`,
    });

    return NextResponse.json({
      matchId: id,
      mercado,
      escopo,
      amostra: { historico: games.length, comDado: serie.length, h2h: h2h.length, dvp: dvpSerie.length },
      jogos,
      bestLine: melhor,
      fonte: "ESPN",
      updatedAt: new Date().toISOString(),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Falha ao calcular a melhor linha.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}

/** Como transformar um jogo do histórico no valor da métrica pedida. */
function extratorDoMercado(mercado: string): (g: HistGame) => number | null {
  const num = (v: number | null | undefined): number | null =>
    v == null || !Number.isFinite(Number(v)) ? null : Number(v);
  switch (mercado) {
    case "corners":
      return (g) => num(g.corners);
    case "corners_jogo":
      return (g) => {
        const own = num(g.corners);
        const opp = num(g.oppCorners);
        return own == null && opp == null ? null : (own ?? 0) + (opp ?? 0);
      };
    case "cards":
      return (g) => {
        if (g.yellow == null && g.red == null) return null;
        return (g.yellow ?? 0) + (g.red ?? 0);
      };
    case "shots":
      return (g) => num(g.shots);
    case "sot":
      return (g) => num(g.sot);
    case "saves":
      return (g) => num(g.saves);
    case "offsides":
      return (g) => num(g.offsides);
    case "goals":
      return (g) => num(g.gf);
    default:
      return () => null;
  }
}

/**
 * O que o ADVERSÁRIO cede na métrica (DvP / Defesas Alvo).
 *
 * Extraído do histórico do próprio adversário, no lado "cedido": escanteios e
 * finalizações que ele sofreu (`opp.*`), cartões que recebeu, gols sofridos,
 * etc. Para "Defesas do goleiro" o contexto útil é o volume de defesas do
 * goleiro adversário (`saves` próprios), não algo "cedido".
 */
function extratorCedido(mercado: string): (g: HistGame) => number | null {
  const num = (v: number | null | undefined): number | null =>
    v == null || !Number.isFinite(Number(v)) ? null : Number(v);
  switch (mercado) {
    case "corners":
      return (g) => num(g.oppCorners);
    case "corners_jogo":
      return (g) => {
        const own = num(g.corners);
        const opp = num(g.oppCorners);
        return own == null && opp == null ? null : (own ?? 0) + (opp ?? 0);
      };
    case "cards":
      return (g) => {
        if (g.yellow == null && g.red == null) return null;
        return (g.yellow ?? 0) + (g.red ?? 0);
      };
    case "shots":
      return (g) => num(g.oppShots);
    case "sot":
      return (g) => num(g.oppSot);
    case "saves":
      return (g) => num(g.saves);
    case "offsides":
      return (g) => num(g.oppOffsides);
    case "goals":
      return (g) => num(g.ga);
    default:
      return () => null;
  }
}

/**
 * O que o ADVERSÁRIO produziu NA MESMA PARTIDA ("cedido") — lê `opp.*` do
 * próprio jogo do time analisado. `null` quando a fonte não trouxe o lado.
 */
function extratorCedidoNoJogo(mercado: string): (g: HistGame) => number | null {
  const num = (v: number | null | undefined): number | null =>
    v == null || !Number.isFinite(Number(v)) ? null : Number(v);
  switch (mercado) {
    case "corners":
      return (g) => num(g.oppCorners);
    case "corners_jogo":
      return (g) => num(g.oppCorners);
    case "cards":
      return (g) => {
        if (g.oppYellow == null && g.oppRed == null) return null;
        return (g.oppYellow ?? 0) + (g.oppRed ?? 0);
      };
    case "shots":
      return (g) => num(g.oppShots);
    case "sot":
      return (g) => num(g.oppSot);
    case "saves":
      return (g) => num(g.oppSaves);
    case "offsides":
      return (g) => num(g.oppOffsides);
    case "goals":
      return (g) => num(g.ga);
    default:
      return () => null;
  }
}
