/**
 * Sonda: por que um jogo específico do histórico ficou sem cache de 1º tempo?
 * Para cada jogo, mostra: existe no Hub? tem id Bzzoiro? o finder acha? o
 * fornecedor devolve 1º tempo?
 *
 *   ./node_modules/.bin/tsx scripts/diag-halves-jogo.ts 401884734
 */
import "dotenv/config";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { hubFixture, hubFixtureSource, hubTeam, matchHalvesCache } from "@/db/schema";
import { bzFindEventId, bzHalfStatsForEvent } from "@/lib/hub/bzzoiro-hub";

const espnIds = process.argv.slice(2);
if (!espnIds.length) { console.error("uso: tsx scripts/diag-halves-jogo.ts <espnId...>"); process.exit(2); }

async function main() {
  for (const espnId of espnIds) {
    const [fx] = await db
      .select({
        id: hubFixture.id,
        data: hubFixture.matchDate,
        casa: hubTeam.name,
      })
      .from(hubFixtureSource)
      .innerJoin(hubFixture, eq(hubFixture.id, hubFixtureSource.fixtureId))
      .leftJoin(hubTeam, eq(hubTeam.id, hubFixture.homeTeamId))
      .where(and(eq(hubFixtureSource.provider, "espn"), eq(hubFixtureSource.externalId, espnId)))
      .limit(1);

    if (!fx) { console.log(`${espnId}: NÃO está no Hub (nenhum fixture com essa fonte ESPN)`); continue; }

    const [fora] = await db
      .select({ nome: hubTeam.name })
      .from(hubFixture)
      .innerJoin(hubTeam, eq(hubTeam.id, hubFixture.awayTeamId))
      .where(eq(hubFixture.id, fx.id));

    const [bz] = await db
      .select({ ext: hubFixtureSource.externalId })
      .from(hubFixtureSource)
      .where(and(eq(hubFixtureSource.fixtureId, fx.id), eq(hubFixtureSource.provider, "bzzoiro")))
      .limit(1);

    const [cache] = await db
      .select({ id: matchHalvesCache.id })
      .from(matchHalvesCache)
      .where(eq(matchHalvesCache.espnId, espnId))
      .limit(1);

    let achado: string | null = bz?.ext ?? null;
    if (!achado && fx.data && fx.casa && fora?.nome) {
      achado = await bzFindEventId({ kickoff: fx.data, homeName: fx.casa, awayName: fora.nome });
    }
    const stats = achado ? await bzHalfStatsForEvent(achado) : null;

    console.log(
      `${espnId} | ${fx.data?.toISOString().slice(0, 16)} ${fx.casa} x ${fora?.nome}` +
        ` | bz_hub=${bz?.ext ?? "-"} | bz_finder=${achado ?? "-"}` +
        ` | 1ºT=${stats?.firstHalf ? "SIM" : "não"} | cache=${cache ? "sim" : "NÃO"}`,
    );
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
