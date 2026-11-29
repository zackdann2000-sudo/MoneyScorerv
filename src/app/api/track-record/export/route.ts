import { NextRequest } from "next/server";
import { picksComConfianca } from "@/lib/trackRecord";
import {
  CABECALHO_DIARIO,
  CABECALHO_PICKS,
  agregarPorDia,
  linhasDiarias,
  linhasPicks,
} from "@/lib/exportacao";
import { formatoDe, respostaArquivo } from "@/lib/download";

export const dynamic = "force-dynamic";

/**
 * GET /api/track-record/export?tipo=picks|diario&formato=csv|xlsx
 *
 * Os dois arquivos do Track Record, sem login (a prova só vale se o usuário
 * puder refazê-la):
 *
 *  · `tipo=picks`  (padrão) → uma linha por palpite publicado, com resultado,
 *     odd, EV, stake, TRUST, CLV e placar. É a planilha "jogo a jogo".
 *  · `tipo=diario` → uma linha por dia: picks, liquidadas, acerto e o mesmo
 *     recorte para Bankers. É a série que desenha o gráfico de tendência.
 *
 * Sem filtros de liga/mês de propósito: o histórico é o que é. Quem quiser
 * recortar filtra na planilha — o arquivo bruto não mente.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const formato = formatoDe(sp.get("formato"));
  const tipo = String(sp.get("tipo") || "picks").toLowerCase();

  try {
    const picks = await picksComConfianca();

    if (tipo === "diario") {
      const dias = agregarPorDia(picks);
      return respostaArquivo(CABECALHO_DIARIO, linhasDiarias(dias), {
        base: "track-record-diario",
        formato,
        aba: "Por dia",
      });
    }

    const ordenadas = [...picks].sort((a, b) => b.matchDate.localeCompare(a.matchDate) || b.id - a.id);
    return respostaArquivo(CABECALHO_PICKS, linhasPicks(ordenadas), {
      base: "track-record-picks",
      formato,
      aba: "Picks",
    });
  } catch {
    const cabecalho = tipo === "diario" ? CABECALHO_DIARIO : CABECALHO_PICKS;
    return respostaArquivo(cabecalho, [], {
      base: tipo === "diario" ? "track-record-diario" : "track-record-picks",
      formato,
      aba: tipo === "diario" ? "Por dia" : "Picks",
    });
  }
}
