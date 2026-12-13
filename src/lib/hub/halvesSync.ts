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
import { bzFindEventId, bzHalfStatsForEvent } from "./bzzoiro-hub";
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
 * Filtros: liga de elite (`isMainLeague`) e jogo precisa ter id na ESPN (é a
 * chave de join com o histórico do time).
 *
 * O id da Bzzoiro NÃO é mais obrigatório para entrar na fila: só os jogos que
 * o Hub viu durante a janela dele têm `hub_fixture_source` da Bzzoiro (233 de
 * 1.170 fixtures FT), então exigir essa linha deixava 80% do histórico do time
 * sem 1º tempo — e o card de escanteios em “Sem base” para quase todo mundo.
 * Quem não tem o id é resolvido por data + nome dos times (`bzFindEventId`),
 * igual o Hub já faz para odds e escalações.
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

/** `source` das linhas que só registram “tentei e o fornecedor não tinha”. */
export const FONTE_SEM_DADO = "bzzoiro:sem-dado";

export async function sincronizarHalves(
  opts: HalvesSyncOptions = {},
): Promise<HalvesSyncResult> {
  const t0 = Date.now();
  /* Teto de 120 dias: a janela do histórico por time é de ~10 jogos (2 a 3
     meses), então um backfill travado em 30 dias nunca alcança o começo da
     amostra. O custo por jogo é o mesmo (1 stats), e `limit`/`budgetMs`
     continuam sendo o freio real. */
  const historyDays = Math.max(1, Math.min(120, Math.floor(opts.historyDays ?? 2)));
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
      homeName: homeT.name,
      awayName: awayT.name,
    })
    .from(hubFixture)
    .innerJoin(hubLeague, eq(hubLeague.id, hubFixture.leagueId))
    /* LEFT: a maioria dos jogos antigos só tem a fonte ESPN no Hub. */
    .leftJoin(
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
        !!r.leagueName &&
        isMainLeague(r.leagueName, r.countryName),
    )
    .slice(0, limit)
    .map((r) => ({
      fixtureId: r.fixtureId,
      espnId: String(r.espnId),
      bzzoiroEventId: String(r.bzId ?? ""),
      homeName: String(r.homeName ?? ""),
      awayName: String(r.awayName ?? ""),
      league: r.leagueName ?? "",
      matchDate: r.matchDate ?? null,
      homeEspnId: r.homeSource === "espn" ? String(r.homeExt ?? "") : "",
      awayEspnId: r.awaySource === "espn" ? String(r.awayExt ?? "") : "",
    }));

  let gravados = 0;
  let conflitos = 0;
  let semDados = 0;
  let falhas = 0;

  /**
   * Marca o jogo como “já tentado, sem dado”.
   *
   * Sem isso o jogo volta para a fila em TODA execução (a linha não existe em
   * `match_halves_cache`), ocupa as `limit` primeiras posições do pool — que é
   * ordenado por data — e o resto do histórico nunca é alcançado: a fila
   * entope. A linha vai com os dois tempos nulos e `source` diferente, então
   * `montarHt` devolve `null` e o jogo simplesmente não entra no denominador
   * (nunca vira zero).
   */
  const marcarSemDado = async (c: CandidatoHalves, bzId: string) => {
    try {
      await db
        .insert(matchHalvesCache)
        .values({ ...montarLinhaHalves({ ...c, bzzoiroEventId: bzId }, { firstHalf: null, secondHalf: null }), source: FONTE_SEM_DADO })
        .onConflictDoNothing();
    } catch {
      /* marcar é otimização de fila; falhar aqui não perde dado nenhum */
    }
  };

  const deveParar = () => budgetMs > 0 && Date.now() - t0 >= budgetMs;

  const rodados = await executarComConcorrencia(
    elegiveis,
    CONCORRENCIA,
    async (c) => {
      try {
        /* Sem id da Bzzoiro no Hub: resolve por data + nomes. Custa no máximo
           3 listas de eventos (uma por dia, cacheadas) e só acontece uma vez
           por jogo — depois disso o cache do halves o tira do pool. */
        let bzId = c.bzzoiroEventId;
        if (!bzId && c.matchDate && c.homeName && c.awayName) {
          bzId =
            (await bzFindEventId({
              kickoff: c.matchDate,
              homeName: c.homeName,
              awayName: c.awayName,
            })) ?? "";
        }
        if (!bzId) {
          semDados++;
          await marcarSemDado(c, "");
          return;
        }
        const res = await bzHalfStatsForEvent(bzId);
        if (!res || (!res.firstHalf && !res.secondHalf)) {
          semDados++;
          await marcarSemDado(c, bzId);
          return;
        }
        const linha = montarLinhaHalves({ ...c, bzzoiroEventId: bzId }, res);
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
