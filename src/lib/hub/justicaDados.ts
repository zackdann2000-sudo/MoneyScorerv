/**
 * Leitura da tabela de justiça — só BANCO, zero chamada de rede.
 *
 * Fonte única de entrada: `hub_fixture` (jogos finalizados da liga/temporada) +
 * `hub_fixture_context` (xG do jogo, quando a fonte publicou) + `hub_team`
 * (nome/escudo). O cálculo em si mora em `justica.ts`, que é puro.
 *
 * Regras de resiliência (o mesmo espírito de `standings.ts`):
 *  - `stage_name` do retrato e da fixture vêm de fornecedores diferentes. Se o
 *    recorte por fase devolver zero jogos, refazemos sem fase em vez de mentir
 *    "não há dados";
 *  - `season_id` pode estar nulo em fixtures antigas: se o recorte por temporada
 *    vier vazio, refazemos só por liga;
 *  - nada aqui "conserta" jogo sem placar: fixture sem `home_score_ft` fica de
 *    fora (o cálculo não inventa resultado).
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { hubFixture, hubFixtureContext, hubLeague, hubTeam } from "@/db/hub-schema";
import { ESTADOS_FINALIZADOS, mediaLiga } from "./amostra";
import { tabelaJustica, type JogoJustica, type TabelaJustica, type TimeJustica } from "./justica";
import { xgDoContexto } from "./queries";
import type { LigaComRetrato } from "./standings";

/** Teto de jogos lidos por liga/temporada — temporada longa não vira full scan. */
const LIMITE_JOGOS = 700;

const FINALIZADOS = [...ESTADOS_FINALIZADOS];

type FixtureJustica = {
  id: number;
  kickoff: Date;
  homeTeamId: number;
  awayTeamId: number;
  homeGoals: number;
  awayGoals: number;
};

async function lerJogosFinais(leagueId: number, seasonId: number | null, stageName: string | null): Promise<FixtureJustica[]> {
  const base = and(eq(hubFixture.leagueId, leagueId), inArray(hubFixture.liveState, FINALIZADOS));
  const colunas = {
    id: hubFixture.id,
    kickoff: hubFixture.matchDate,
    homeTeamId: hubFixture.homeTeamId,
    awayTeamId: hubFixture.awayTeamId,
    homeGoals: hubFixture.homeScoreFt,
    awayGoals: hubFixture.awayScoreFt,
  };

  /* Tentativa 1: o recorte mais específico (temporada + fase). */
  if (seasonId != null && stageName) {
    const r = await db
      .select(colunas)
      .from(hubFixture)
      .where(and(base, eq(hubFixture.seasonId, seasonId), eq(hubFixture.stageName, stageName)))
      .orderBy(desc(hubFixture.matchDate))
      .limit(LIMITE_JOGOS);
    if (r.length) return r;
  }

  /* Tentativa 2: temporada apenas. */
  if (seasonId != null) {
    const r = await db
      .select(colunas)
      .from(hubFixture)
      .where(and(base, eq(hubFixture.seasonId, seasonId)))
      .orderBy(desc(hubFixture.matchDate))
      .limit(LIMITE_JOGOS);
    if (r.length) return r;
  }

  /* Tentativa 3: só a liga (fixture sem temporada vinculada). */
  return db.select(colunas).from(hubFixture).where(base).orderBy(desc(hubFixture.matchDate)).limit(LIMITE_JOGOS);
}

/**
 * Competições que o motor consegue recalcular HOJE (ao menos 1 jogo finalizado
 * no banco), da maior para a menor.
 *
 * Existe porque a lista de `ligasComRetrato()` depende do sync do retrato: numa
 * competição com jogos gravados e sem retrato oficial o seletor ficava vazio e a
 * tela não oferecia nem a aba de justiça. Ordem por volume de jogos põe as
 * competições realmente cobertas no topo.
 */
export async function ligasComJogos(): Promise<LigaComRetrato[]> {
  const rows = await db
    .select({
      id: hubLeague.id,
      name: hubLeague.name,
      slug: hubLeague.slug,
      externalRef: hubLeague.externalRef,
      countryName: hubLeague.countryName,
      isCup: hubLeague.hasKnockout,
      jogos: sql<number>`count(${hubFixture.id})::int`,
    })
    .from(hubLeague)
    .innerJoin(hubFixture, and(eq(hubFixture.leagueId, hubLeague.id), inArray(hubFixture.liveState, FINALIZADOS)))
    .groupBy(hubLeague.id, hubLeague.name, hubLeague.slug, hubLeague.externalRef, hubLeague.countryName, hubLeague.hasKnockout)
    .orderBy(desc(sql`count(${hubFixture.id})`));
  return rows.map(({ jogos: _jogos, ...liga }) => liga);
}

/**
 * Tabela de justiça de uma liga. `times` (o retrato oficial) é OPCIONAL: quando
 * vem, os pontos reais e o escudo são os de lá; quando falta, os pontos são
 * somados dos próprios jogos e o nome sai do banco.
 */
export async function lerTabelaJustica(
  leagueId: number,
  opts: { seasonId?: number | null; stageName?: string | null; times?: TimeJustica[]; rho?: number } = {},
): Promise<TabelaJustica | null> {
  const jogos = await lerJogosFinais(leagueId, opts.seasonId ?? null, opts.stageName ?? null);
  if (!jogos.length) return null;

  const idsTimes = new Set<number>();
  for (const j of jogos) {
    idsTimes.add(j.homeTeamId);
    idsTimes.add(j.awayTeamId);
  }

  const [nomes, contexto] = await Promise.all([
    db
      .select({ id: hubTeam.id, name: hubTeam.name, logoUrl: hubTeam.logoUrl })
      .from(hubTeam)
      .where(inArray(hubTeam.id, [...idsTimes])),
    db
      .select({ fixtureId: hubFixtureContext.fixtureId, stats: hubFixtureContext.stats })
      .from(hubFixtureContext)
      .where(inArray(hubFixtureContext.fixtureId, jogos.map((j) => j.id))),
  ]);

  const nomePorId = new Map(nomes.map((n) => [n.id, n] as const));
  const xgPorJogo = new Map<number, { home: number; away: number }>();
  for (const c of contexto) {
    const xg = xgDoContexto(c.stats);
    if (xg) xgPorJogo.set(c.fixtureId, xg);
  }

  /* O retrato oficial manda nos pontos/escudo; o resto sai do banco. */
  const oficiais = new Map((opts.times ?? []).map((t) => [t.teamId, t] as const));
  const times: TimeJustica[] = [];
  for (const id of idsTimes) {
    const nome = nomePorId.get(id);
    const oficial = oficiais.get(id);
    if (!nome && !oficial) continue;
    times.push({
      teamId: id,
      teamName: oficial?.teamName ?? nome?.name ?? `Time ${id}`,
      teamLogo: oficial?.teamLogo ?? nome?.logoUrl ?? null,
      pontos: oficial?.pontos ?? null,
    });
  }

  let gols = 0;
  const entrada: JogoJustica[] = jogos.map((j) => {
    const xg = xgPorJogo.get(j.id) ?? null;
    gols += j.homeGoals + j.awayGoals;
    return {
      id: j.id,
      homeTeamId: j.homeTeamId,
      awayTeamId: j.awayTeamId,
      homeGoals: j.homeGoals,
      awayGoals: j.awayGoals,
      xgHome: xg?.home ?? null,
      xgAway: xg?.away ?? null,
    };
  });

  return tabelaJustica({
    jogos: entrada,
    times,
    leagueGoalAvg: mediaLiga(gols, jogos.length),
    rho: opts.rho,
  });
}
