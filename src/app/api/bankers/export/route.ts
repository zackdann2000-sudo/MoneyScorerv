import { NextRequest, NextResponse } from "next/server";
import { ehBanker } from "@/lib/bankers";
import { picksComConfianca } from "@/lib/trackRecord";
import { CABECALHO_PICKS, linhasPicks } from "@/lib/exportacao";
import { formatoDe, respostaArquivo } from "@/lib/download";

export const dynamic = "force-dynamic";

/**
 * GET /api/bankers/export?formato=csv|xlsx
 *
 * Baixa **todos** os Bankers do ledger (TRUST ≥ 9, ou prob ≥ 80% quando a nota
 * não foi congelada), do mais recente para o mais antigo. Sem login, sem filtro
 * escondido: é o mesmo recorte que a tela `/bankers` mostra, no formato bruto.
 *
 * Colunas em `lib/exportacao.ts`; a régua é a mesma de `lib/bankers.ts`, então o
 * arquivo nunca discorda da tela.
 */
export async function GET(req: NextRequest) {
  const formato = formatoDe(req.nextUrl.searchParams.get("formato"));
  try {
    const picks = await picksComConfianca();
    const bankers = picks
      .filter((p) => ehBanker(p))
      .sort((a, b) => b.matchDate.localeCompare(a.matchDate) || b.id - a.id);

    return respostaArquivo(CABECALHO_PICKS, linhasPicks(bankers), {
      base: "bankers",
      formato,
      aba: "Bankers",
    });
  } catch {
    /* Falha de banco exporta planilha vazia COM cabeçalho — melhor um arquivo
       que mostra "não há linha" do que um 500 que o usuário lê como app quebrado. */
    return respostaArquivo(CABECALHO_PICKS, [], { base: "bankers", formato, aba: "Bankers" });
  }
}
