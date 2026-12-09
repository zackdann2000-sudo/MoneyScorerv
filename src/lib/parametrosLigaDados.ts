/**
 * Leitura dos parâmetros estruturais da liga — só BANCO, zero chamada de rede.
 *
 * Fonte única: `hub_fixture` (jogos FINALIZADOS da competição). A conta mora em
 * `parametrosLiga.ts`, que é pura; aqui só se busca e se cacheia.
 *
 * ## Por que ler do banco e não de um fornecedor
 *
 * A média de gols e a razão de mando de uma liga mudam devagar (temporada
 * inteira). O `hub_fixture` já tem o placar final de tudo o que o sync gravou —
 * pedir isso a um fornecedor a cada análise seria pagar rede por um número que
 * só muda quando um jogo termina. Cache de 6 h pela mesma razão.
 *
 * ## Regras
 *
 * - Nada de jogo sem placar: só entram `FT`, `AET` e `PEN` (mesma lista de
 *   `ESTADOS_FINALIZADOS` do hub).
 * - Janela: os `LIMITE_JOGOS` jogos mais recentes. Duas temporadas de uma liga
 *   grande — suficiente para o empirical Bayes e longe de virar full scan.
 * - Liga não encontrada, banco fora, tabela vazia: devolve `null` e quem chama
 *   mantém o prior (2,65 / 1,18 / 0,92). Ausência de dado não inventa número.
 */
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { hubFixture, hubLeague } from "@/db/hub-schema";
import { cached } from "@/lib/cache";
import { ESTADOS_FINALIZADOS } from "@/lib/hub/amostra";
import { parametrosDeLiga, type ParametrosLiga } from "@/lib/parametrosLiga";

/** Teto de jogos lidos por liga (duas temporadas de calendário cheio). */
export const LIMITE_JOGOS = 700;

/** TTL do cache: parâmetro estrutural muda quando um jogo termina, não a cada request. */
export const TTL_PARAMETROS_LIGA_MS = 6 * 60 * 60 * 1000;

const FINALIZADOS = [...ESTADOS_FINALIZADOS];

/** Jogos finalizados com placar — o insumo cru da conta. */
async function lerJogosFinais(leagueId: number): Promise<{ homeGoals: number; awayGoals: number }[]> {
  return db
    .select({ homeGoals: hubFixture.homeScoreFt, awayGoals: hubFixture.awayScoreFt })
    .from(hubFixture)
    .where(and(eq(hubFixture.leagueId, leagueId), inArray(hubFixture.liveState, FINALIZADOS)))
    .orderBy(desc(hubFixture.matchDate))
    .limit(LIMITE_JOGOS);
}

/** Id interno da liga a partir da chave do fornecedor (`eng.1`) ou do slug. */
async function idDaLiga(chave: string): Promise<number | null> {
  const rows = await db
    .select({ id: hubLeague.id })
    .from(hubLeague)
    .where(
      or(
        and(eq(hubLeague.source, "espn"), eq(hubLeague.externalRef, chave)),
        eq(hubLeague.slug, chave),
      ),
    )
    .limit(1);
  return rows[0]?.id ?? null;
}

/** Parâmetros de uma liga já resolvida por id interno. `null` = sem jogos. */
export async function parametrosDaLiga(leagueId: number): Promise<ParametrosLiga | null> {
  if (!Number.isFinite(leagueId) || leagueId <= 0) return null;
  return cached(`parametrosLiga:id:${leagueId}`, TTL_PARAMETROS_LIGA_MS, async () => {
    const jogos = await lerJogosFinais(leagueId);
    if (!jogos.length) return null;
    return parametrosDeLiga(jogos);
  });
}

/**
 * Parâmetros da liga pela CHAVE do fornecedor (a mesma que as rotas usam:
 * `eng.1`, `bra.1`, ...) ou pelo slug. `null` quando a liga não está no banco.
 */
export async function parametrosDaLigaEspn(chave: string | null | undefined): Promise<ParametrosLiga | null> {
  const k = String(chave ?? "").trim();
  if (!k) return null;
  return cached(`parametrosLiga:chave:${k}`, TTL_PARAMETROS_LIGA_MS, async () => {
    const id = await idDaLiga(k);
    if (id == null) return null;
    const jogos = await lerJogosFinais(id);
    if (!jogos.length) return null;
    return parametrosDeLiga(jogos);
  });
}

/**
 * Forma pronta para o `runModel`: nível de gols (argumento) + par de mando
 * (complemento). Devolve `null` quando não há parâmetro medido, e aí o motor
 * fica exatamente como antes.
 */
export function paraMotor(
  p: ParametrosLiga | null | undefined,
): { mediaGols: number; liga: { mandoCasa: number; mandoFora: number } } | null {
  if (!p) return null;
  return { mediaGols: p.mediaGols, liga: { mandoCasa: p.mandoCasa, mandoFora: p.mandoFora } };
}
