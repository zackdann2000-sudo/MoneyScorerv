import { NextRequest, NextResponse } from "next/server";
import { getAllMatches, getTeamHistory, todayYmd } from "@/lib/espn";
import { filtroLigasPrincipais } from "@/lib/mainLeagues";
import {
  ranquearRadar,
  ehMercadoRadar,
  validarLinha,
  linhaNaFaixa,
  LINHA_PADRAO,
  FAIXA_LINHA,
  PISO_PADRAO,
  ROTULO_MERCADO,
  type ConfrontoRadar,
  type JogoRadar,
} from "@/lib/radarMercados";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * RADAR DE MERCADOS — API.
 *
 * GET /api/radar-mercados?mercado=escanteios&linha=9.5&piso=0.65&date=YYYYMMDD
 *
 * Varre os jogos do dia nas ligas de elite (o mesmo `getAllMatches` do Tips
 * Radar), carrega o histórico recente dos dois times de cada jogo e ranqueia
 * pela probabilidade de Over na linha escolhida — módulo puro em
 * `lib/radarMercados.ts`, Poisson sobre λ cruzado (produzido × cedido).
 *
 * Regras:
 *   • Só ligas principais (`filtroLigasPrincipais`) — a varredura gasta 11
 *     requests ESPN por time; sem teto isso derruba o Termux.
 *   • Varredura limitada (`maxJogos`, cap 15), igual ao Tips Radar.
 *   • Time sem histórico da ESPN → jogo fora, contado em `semFonte`
 *     (diferente de `semBase`, que é amostra curta com dado na mão).
 *   • Nunca inventa número: linha só meia-linha, dentro da faixa do mercado.
 */

const MAX_JOGOS_CAP = 15;

/** "21:30" no fuso do produto — mesma regra do opportunitiesEngine. */
function horaSP(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);

  const mercadoParam = url.searchParams.get("mercado") ?? "escanteios";
  if (!ehMercadoRadar(mercadoParam)) {
    return NextResponse.json(
      { error: `Mercado inválido: "${mercadoParam}". Use escanteios | cartoes | faltas.` },
      { status: 400 },
    );
  }

  const linhaParam = url.searchParams.get("linha");
  const linha = linhaParam == null ? LINHA_PADRAO[mercadoParam] : Number(linhaParam);
  if (!validarLinha(linha) || !linhaNaFaixa(mercadoParam, linha)) {
    const f = FAIXA_LINHA[mercadoParam];
    return NextResponse.json(
      { error: `Linha inválida para ${mercadoParam}: use meia-linha entre ${f.min} e ${f.max}.` },
      { status: 400 },
    );
  }

  const piso = Math.min(0.99, Math.max(0.05, Number(url.searchParams.get("piso") ?? PISO_PADRAO)));
  const maxJogos = Math.min(MAX_JOGOS_CAP, Math.max(1, Number(url.searchParams.get("maxJogos") ?? 10)));
  const liga = url.searchParams.get("liga") || "all";
  const date = String(url.searchParams.get("date") || todayYmd()).replace(/-/g, "");

  let jogos = await getAllMatches(date, liga === "all" ? undefined : [liga]).catch(() => []);
  jogos = jogos.filter((m) => m.state !== "post");
  if (liga === "all") jogos = jogos.filter(filtroLigasPrincipais);
  const varridos = jogos.length;
  jogos = jogos.slice(0, maxJogos);

  let semFonte = 0;
  const confrontos: ConfrontoRadar[] = [];

  /* Concorrência contida: cada jogo custa até 22 requests ESPN (11 por time). */
  const lote = 3;
  for (let i = 0; i < jogos.length; i += lote) {
    const fatia = jogos.slice(i, i + lote);
    const resultados = await Promise.all(
      fatia.map(async (m) => {
        const [h, a] = await Promise.all([
          getTeamHistory(m.league, m.home.id, 10).catch(() => null),
          getTeamHistory(m.league, m.away.id, 10).catch(() => null),
        ]);
        if (!h || !a || !h.games.length || !a.games.length) return null;
        return {
          id: m.id,
          liga: m.leagueName || m.league,
          hora: horaSP(m.date),
          casa: { nome: m.home.name, jogos: h.games as unknown as JogoRadar[] },
          fora: { nome: m.away.name, jogos: a.games as unknown as JogoRadar[] },
        } satisfies ConfrontoRadar;
      }),
    );
    for (const r of resultados) {
      if (r) confrontos.push(r);
      else semFonte++;
    }
  }

  const resultado = ranquearRadar(confrontos, mercadoParam, linha, { piso });

  return NextResponse.json({
    geradoEm: new Date().toISOString(),
    mercado: mercadoParam,
    rotulo: ROTULO_MERCADO[mercadoParam],
    linha,
    piso,
    varridos,
    analisados: confrontos.length,
    semFonte,
    ...resultado,
  });
}
