import { NextRequest, NextResponse } from "next/server";
import { getTeamHistoryElenco, type JogadorStatsJogo } from "@/lib/espn";
import { aplicarMinutos, mediaUltimosJogos, JANELA_PADRAO, type JogoJogador } from "@/lib/playerLast10";
import { buscarMinutosUltimosJogos } from "@/lib/playerMinutesAF";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * GET /api/players/[id]/last10?league=bra.1&teamId=202&metrica=finalizacoes&janela=10
 *
 * Série "últimos 10 jogos" de UM jogador para uma métrica, a partir do elenco
 * histórico do ESPN (`getTeamHistoryElenco`). Calcula a média EXCLUINDO os
 * jogos em que ele não entrou (`playerLast10.mediaUltimosJogos`).
 *
 * Regra de dados: minutos vêm `null` quando o ESPN não publica (o roster do
 * resumo não traz "minutes") → a UI mostra "Indisponível". Nada é inventado.
 * Métricas que o ESPN não publica por atleta (passes) voltam sem base.
 *
 * PASSADA ADITIVA (API-Football): quando sobrou minuto `null` e a tela mandou
 * `?time=<nome do time>`, `buscarMinutosUltimosJogos` tenta `games.minutes`
 * com cache de 24h por time. Se a API falhar/estourar cota, os minutos seguem
 * `null` — o card continua "Indisponível". O ESPN nunca é substituído.
 */
const CAMPO: Record<string, keyof JogadorStatsJogo | null> = {
  gols: "gols",
  assistencias: "assistencias",
  finalizacoes: "finalizacoes",
  chutesNoGol: "chutesNoGol",
  faltasCometidas: "faltasCometidas",
  faltasSofridas: "faltasSofridas",
  cartoes: "cartoes",
  defesas: "defesas",
  // ESPN não publica passes por atleta no futebol.
  passes: null,
  passesCertos: null,
};

const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  const league = sp.get("league") || "bra.1";
  const teamId = String(sp.get("teamId") || "").trim();
  const timeNome = String(sp.get("time") || "").trim();
  const metrica = String(sp.get("metrica") || "finalizacoes");
  const janelaBruta = Number(sp.get("janela") || JANELA_PADRAO);
  const janela = Math.min(20, Math.max(3, Number.isFinite(janelaBruta) ? janelaBruta : JANELA_PADRAO));

  if (!teamId) return NextResponse.json({ error: "Informe o time (teamId)." }, { status: 400 });
  if (!(metrica in CAMPO)) return NextResponse.json({ error: "Métrica inválida." }, { status: 400 });

  try {
    const hist = await getTeamHistoryElenco(league, teamId, Math.max(janela, 10)).catch(() => null);
    if (!hist) return NextResponse.json({ error: "Histórico indisponível na fonte para este time." }, { status: 502 });

    const jogador = hist.players.find((p) => p.id === id);
    if (!jogador) return NextResponse.json({ error: "Jogador não encontrado no elenco recente." }, { status: 404 });

    const campo = CAMPO[metrica];
    const games = hist.games;

    const entradas: JogoJogador[] = jogador.jogos.map((st, i) => {
      const g = games[i];
      const data = g?.date;
      const adversario = g?.opp?.short || g?.opp?.name;
      if (!st) {
        // Não entrou em campo neste jogo (null = fora do elenco da partida).
        return { data, adversario, valor: null, minutos: null, entrou: null, saiu: null, jogou: false };
      }
      const valor = campo ? num(st[campo]) : null;
      return {
        data,
        adversario,
        valor,
        minutos: num(st.minutos),
        entrou: st.entrou ?? null,
        saiu: st.saiu ?? null,
        jogou: true,
      };
    });

    /* ---- Passada aditiva: minutos da API-Football (cache 24h) ----
       Só quando (a) a tela mandou o nome do time e (b) sobrou minuto `null`.
       Qualquer falha/cota estourada mantém o `null` → "Indisponível". */
    let jornada: JogoJogador[] = entradas;
    let minutosFonte: string | null = null;
    if (timeNome && entradas.some((e) => e.minutos == null)) {
      const mins = await buscarMinutosUltimosJogos({
        timeNome,
        jogadorNome: jogador.nome,
        jogos: entradas.map((e) => ({ data: e.data, adversario: e.adversario })),
      }).catch(() => null);
      if (mins) {
        jornada = aplicarMinutos(entradas, mins.porJogo);
        minutosFonte = mins.fonte === "cache" ? "API-Football (cache 24h)" : "API-Football";
      }
    }

    const resumo = mediaUltimosJogos(jornada, janela);

    return NextResponse.json({
      jogador: { id: jogador.id, nome: jogador.nome, posicao: jogador.posicao, foto: jogador.foto },
      metrica,
      janela,
      resumo,
      fonte: "ESPN",
      minutosDisponiveis: hist.players.some((p) => p.jogos.some((j) => j?.minutos != null)),
      minutosFonte,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Falha ao montar os últimos 10 do jogador.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
