/**
 * BACKFILL do cache de 1º/2º tempo (`match_halves_cache`) — roda o MESMO
 * `sincronizarHalves` do cron, mas com janela larga e em loop, até a fila
 * esvaziar. Serve para duas coisas:
 *
 *   1. popular de uma vez o histórico que o cron diário (historyDays=2) nunca
 *      alcança, e
 *   2. provar que a gravação funciona, mostrando os escanteios do 1º tempo de
 *      um time específico no fim.
 *
 *   ./node_modules/.bin/tsx scripts/backfill-halves.ts               # tudo (30d)
 *   ./node_modules/.bin/tsx scripts/backfill-halves.ts Hoffenheim    # + confere o time
 *   ./node_modules/.bin/tsx scripts/backfill-halves.ts --days 120 --rodadas 20
 *
 * Custo: 1 request de stats por jogo + listas de eventos por dia (cacheadas).
 * É idempotente: jogo já cacheado nunca é buscado de novo.
 */
import "dotenv/config";
import { desc, eq, ilike } from "drizzle-orm";
import { db } from "@/db";
import { hubFixture, hubLeague, hubTeam, matchHalvesCache } from "@/db/schema";
import { sincronizarHalves } from "@/lib/hub/halvesSync";

const args = process.argv.slice(2);
const time = args.find((a) => !a.startsWith("--")) ?? "";
const dias = Number(args[args.indexOf("--days") + 1]) || 30;
const MAX_RODADAS = Number(args[args.indexOf("--rodadas") + 1]) || 20;

async function main() {
  for (let i = 1; i <= MAX_RODADAS; i++) {
    const r = await sincronizarHalves({ historyDays: dias, limit: 200, budgetMs: 40_000 });
    console.log(`rodada ${i}:`, JSON.stringify(r));
    /* Fila vazia (nada elegível) → acabou. Sem `pulados` → o orçamento não
       corta nada, então a próxima rodada não teria trabalho novo. */
    if (r.elegiveis === 0 || r.pulados === 0) break;
  }

  if (!time) return;

  const linhas = await db
    .select({
      data: hubFixture.matchDate,
      liga: hubLeague.name,
      casa: hubTeam.name,
      bzzoiro: matchHalvesCache.bzzoiroEventId,
      espn: matchHalvesCache.espnId,
      firstHalf: matchHalvesCache.firstHalf,
    })
    .from(hubFixture)
    .innerJoin(hubLeague, eq(hubLeague.id, hubFixture.leagueId))
    .innerJoin(hubTeam, eq(hubTeam.id, hubFixture.homeTeamId))
    .leftJoin(matchHalvesCache, eq(matchHalvesCache.fixtureId, hubFixture.id))
    .where(ilike(hubTeam.name, `%${time}%`))
    .orderBy(desc(hubFixture.matchDate))
    .limit(12);

  console.log(`\n===== jogos em casa de "${time}" =====`);
  for (const l of linhas) {
    const ht = l.firstHalf;
    const d = l.data ? l.data.toISOString().slice(0, 10) : "—";
    console.log(
      ht
        ? `${d} ${l.liga} | 1ºT escanteios casa=${ht.home.corners} fora=${ht.away.corners} (bz ${l.bzzoiro})`
        : `${d} ${l.liga} | SEM cache de 1º tempo`,
    );
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
