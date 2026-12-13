import { inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { matchHalvesCache, type HalvesLado } from "@/db/schema";

/**
 * Leitura do cache de 1º/2º tempo (`match_halves_cache`) pelo app.
 *
 * Só o cron (`sincronizarHalves`) escreve; aqui apenas LEMOS. Se a migração
 * ainda não foi aplicada ou a tabela está vazia, devolvemos mapa vazio —
 * nunca erro: os mercados de 1º tempo caem em "Indisponível" com aviso.
 */

export type HalvesDoJogo = {
  firstHalf: HalvesLado | null;
  secondHalf: HalvesLado | null;
};

/**
 * Mapa `espnId -> {firstHalf, secondHalf}` para os ids pedidos.
 * Ids duplicados/vazios são ignorados. Uma única query `IN (...)`.
 */
export async function halvesPorEspnIds(
  ids: readonly string[],
): Promise<Map<string, HalvesDoJogo>> {
  const limpos = [...new Set(ids.map((s) => String(s ?? "").trim()).filter(Boolean))];
  if (!limpos.length) return new Map();

  try {
    const linhas = await db
      .select({
        espnId: matchHalvesCache.espnId,
        firstHalf: matchHalvesCache.firstHalf,
        secondHalf: matchHalvesCache.secondHalf,
      })
      .from(matchHalvesCache)
      .where(inArray(matchHalvesCache.espnId, limpos));

    const mapa = new Map<string, HalvesDoJogo>();
    for (const l of linhas) {
      const id = String(l.espnId ?? "").trim();
      if (!id) continue;
      mapa.set(id, { firstHalf: l.firstHalf ?? null, secondHalf: l.secondHalf ?? null });
    }
    return mapa;
  } catch {
    // Tabela ausente (migração não aplicada) ou banco indisponível → sem base.
    return new Map();
  }
}

/**
 * `true` se há QUALQUER linha no cache. Usado no GET do Radar para decidir se
 * os mercados de 1º tempo aparecem ATIVOS (cache aquecido) ou com o aviso de
 * "aguardando aquecimento". É um `LIMIT 1`, barato.
 */
export async function halvesTemDados(): Promise<boolean> {
  try {
    const [linha] = await db
      .select({ id: matchHalvesCache.id })
      .from(matchHalvesCache)
      /* Linha de “tentei e o fornecedor não tinha” não aquece nada: só conta
         como cache quente quem tem alguma estatística por tempo. */
      .where(ne(matchHalvesCache.source, "bzzoiro:sem-dado"))
      .limit(1);
    return !!linha;
  } catch {
    return false;
  }
}
