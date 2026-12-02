import { and, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  hubFixture,
  hubFixtureSource,
  hubLeague,
  hubTeam,
  matchHalvesCache,
} from "@/db/schema";
import { isMainLeague } from "@/lib/mainLeagues";
import { bzHalfStatsForEvent } from "./bzzoiro-hub";
import {
  type CandidatoHalves,
  executarComConcorrencia,
  montarLinhaHalves,
} from "./halvesPlan";

/**
 * Pré-computa as estatísticas de 1º/2º tempo dos jogos ENCERRADOS, direto no
 * banco, para o Tips Radar ler sem NENHUMA chamada de fornecedor no request.
 *
 * Só o cron chama isto (`?acao=halves`). Jogo encerrado é imutável, então:
 *   • o `INSERT` é `ON CONFLICT DO NOTHING` — jogo já sincronizado não gasta
 *     chamada de novo;
 *   • `historyDays` pequeno no dia a dia (2) e maior no backfill semanal (7).
 *
 * O `budgetMs` existe porque a função serverless tem teto de execução: ao
 * estourar, paramos de iniciar novos jogos e reportamos quantos ficaram de
 * fora (`pulados`) — a próxima execução pega o resto, pois é idempotente.
 *
 * Filtros: liga de elite (`isMainLeague`), jogo precisa ter id na Bzzoiro
 * (para buscar o stats) E id na ESPN (chave de join com o histórico do time).
 */

export type HalvesSyncOptions = {
  /** Janela de dias para trás. Padrão 2. */
  historyDays?: number;
  /** Máximo de jogos gravados por execução. Padrão 60. */
  limit?: number;
  /** Orçamento de tempo em ms; 0 = sem teto. Padrão 45s. */
  budgetMs?: number;
};

export type HalvesSyncResult = {
  ok: boolean;
  candidatos: number; // linhas do banco na janela (antes dos filtros)
  elegiveis: number; // após elite + ids obrigatórios
  gravados: number; // INSERTs efetivos
  conflitos: number; // já estavam no cache (ON CONFLICT)
  semDados: number; // fornecedor respondeu sem 1º/2º tempo
  falhas: number; // erro de rede/banco por jogo
  pulados: number; // não iniciados por orçamento
  duracaoMs: number;
};

const TETO_LIMIT = 200;
const CONCORRENCIA = 3;

export async function sincronizarHalves(
  opts: HalvesSyncOptions = {},
): Promise<HalvesSyncResult> {
  const t0 = Date.now();
  const historyDays = Math.max(1, Math.min(30, Math.floor(opts.historyDays ?? 2)));
  const limit = Math.max(1, Math.min(TETO_LIMIT, Math.floor(opts.limit ?? 60)));
  const budgetMs = Math.max(0, Math.floor(opts.budgetMs ?? 45_000));
  const desde = new Date(Date.now() - historyDays * 86_400_000);

  const bzSrc = alias(hubFixtureSource, "bz_src");
  const espSrc = alias(hubFixtureSource, "esp_src");
  const homeT = alias(hubTeam, "home_t");
  const awayT = alias(hubTeam, "away_t");

  // Puxamos um pool maior que o limite porque o filtro de liga de elite roda em
  // JS (o catálogo mora em `mainLeagues.ts`) e pode descartar parte das linhas.
  const limiteBruto = Math.min(400, limit * 5);

  const brutos = await db
    .select({
      fixtureId: hubFixture.id,
      matchDate: hubFixture.matchDate,
      leagueName: hubLeague.name,
      countryName: hubLeague.countryName,
      bzId: bzSrc.externalId,
      espnId: espSrc.externalId,
      homeExt: homeT.externalRef,
      awayExt: awayT.externalRef,
      homeSource: homeT.source,
      awaySource: awayT.source,
    })
    .from(hubFixture)
    .innerJoin(hubLeague, eq(hubLeague.id, hubFixture.leagueId))
    .innerJoin(
      bzSrc,
      and(eq(bzSrc.fixtureId, hubFixture.id), eq(bzSrc.provider, "bzzoiro")),
    )
    .innerJoin(
      espSrc,
      and(eq(espSrc.fixtureId, hubFixture.id), eq(espSrc.provider, "espn")),
    )
    .innerJoin(homeT, eq(homeT.id, hubFixture.homeTeamId))
    .innerJoin(awayT, eq(awayT.id, hubFixture.awayTeamId))
    .leftJoin(matchHalvesCache, eq(matchHalvesCache.fixtureId, hubFixture.id))
    .where(
      and(
        inArray(hubFixture.liveState, ["FT", "AET", "PEN"]),
        gte(hubFixture.matchDate, desde),
        isNull(matchHalvesCache.id), // já sincronizado não entra no pool
      ),
    )
    .orderBy(desc(hubFixture.matchDate))
    .limit(limiteBruto);

  const candidatos = brutos.length;

  const elegiveis: CandidatoHalves[] = brutos
    .filter(
      (r) =>
        !!r.espnId &&
        !!r.bzId &&
        isMainLeague(r.leagueName, r.countryName),
    )
    .slice(0, limit)
    .map((r) => ({
      fixtureId: r.fixtureId,
      espnId: String(r.espnId),
      bzzoiroEventId: String(r.bzId),
      league: r.leagueName ?? "",
      matchDate: r.matchDate ?? null,
      homeEspnId: r.homeSource === "espn" ? String(r.homeExt ?? "") : "",
      awayEspnId: r.awaySource === "espn" ? String(r.awayExt ?? "") : "",
    }));

  let gravados = 0;
  let conflitos = 0;
  let semDados = 0;
  let falhas = 0;

  const deveParar = () => budgetMs > 0 && Date.now() - t0 >= budgetMs;

  const rodados = await executarComConcorrencia(
    elegiveis,
    CONCORRENCIA,
    async (c) => {
      try {
        const res = await bzHalfStatsForEvent(c.bzzoiroEventId);
        if (!res || (!res.firstHalf && !res.secondHalf)) {
          semDados++;
          return;
        }
        const linha = montarLinhaHalves(c, res);
        const inseridos = await db
          .insert(matchHalvesCache)
          .values(linha)
          .onConflictDoNothing()
          .returning({ id: matchHalvesCache.id });
        if (inseridos.length) gravados++;
        else conflitos++;
      } catch {
        falhas++;
      }
    },
    deveParar,
  );

  const pulados = elegiveis.length - rodados;

  return {
    ok: falhas === 0,
    candidatos,
    elegiveis: elegiveis.length,
    gravados,
    conflitos,
    semDados,
    falhas,
    pulados,
    duracaoMs: Date.now() - t0,
  };
}
