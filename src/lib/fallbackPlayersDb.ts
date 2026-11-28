/**
 * Leitura da base auxiliar de jogadores (`fallback_team_map` + `fallback_players`).
 *
 * Separado de `fallbackPlayers.ts` de propósito: aquele é puro (merge testável
 * sem banco), este fala com o Drizzle. Se o banco cair, tudo aqui devolve vazio
 * — o chamador fica com o plantel da API, nunca com erro na tela.
 *
 * REGRA: quem manda é a API. Estas funções só respondem "o que o fallback tem"
 * e o merge fica com `mergeSquad`, que descarta todo nome já presente na API.
 */
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { fallbackPlayers, fallbackTeamMap } from "@/db/schema";
import { cached } from "@/lib/cache";
import { normName } from "@/lib/playerKey";
import {
  mergeSquad,
  elencoBaseParaExibicao,
  type ElencoBase,
  type FallbackPlayer,
  type MergeSquadResult,
  type Posicao,
  type ApiPlayerLike,
} from "@/lib/fallbackPlayers";

/** 10 min: a tabela só muda quando alguém roda o import. */
const TTL = 10 * 60_000;

export type TimeMapeado = {
  teamKey: string;
  teamName: string;
  countryCode: string;
  division: number;
  externalTeamId: string | null;
};

function paraJogador(r: {
  teamKey: string;
  countryCode: string;
  division: number;
  position: string;
  name: string;
  nameNorm: string;
  verified: boolean;
}): FallbackPlayer {
  return {
    teamKey: r.teamKey,
    countryCode: r.countryCode,
    division: r.division,
    position: r.position as Posicao,
    name: r.name,
    nameNorm: r.nameNorm,
    verified: r.verified,
  };
}

/** Todos os times que têm nome real (o resto do arquivo é só slot anônimo). */
export async function carregarMapaDeTimes(): Promise<TimeMapeado[]> {
  return cached("fallback:teammap", TTL, async () => {
    const rows = await db
      .select({
        teamKey: fallbackTeamMap.teamKey,
        teamName: fallbackTeamMap.teamName,
        countryCode: fallbackTeamMap.countryCode,
        division: fallbackTeamMap.division,
        externalTeamId: fallbackTeamMap.externalTeamId,
      })
      .from(fallbackTeamMap);
    return rows;
  }).catch(() => [] as TimeMapeado[]);
}

/** Plantel de fallback de um time pelo `team_key` do arquivo ("br_0"). */
export async function carregarPlantelFallback(teamKey: string): Promise<FallbackPlayer[]> {
  const chave = String(teamKey || "").trim();
  if (!chave) return [];
  return cached(`fallback:squad:${chave}`, TTL, async () => {
    const rows = await db
      .select({
        teamKey: fallbackPlayers.teamKey,
        countryCode: fallbackPlayers.countryCode,
        division: fallbackPlayers.division,
        position: fallbackPlayers.position,
        name: fallbackPlayers.name,
        nameNorm: fallbackPlayers.nameNorm,
        verified: fallbackPlayers.verified,
      })
      .from(fallbackPlayers)
      .where(and(eq(fallbackPlayers.teamKey, chave), eq(fallbackPlayers.ativo, true)));
    return rows.map(paraJogador);
  }).catch(() => [] as FallbackPlayer[]);
}

/**
 * Resolve o `team_key` a partir do nome do time ("Flamengo", "Sao Paulo").
 *
 * Casamento exato por nome normalizado (`fallback_team_map` é preenchido à mão,
 * então não existe tolerância a apelido aqui: "Fla" não é Flamengo).
 */
export async function acharTimePorNome(teamName: string): Promise<TimeMapeado | null> {
  const alvo = normName(teamName);
  if (!alvo) return null;
  const mapa = await carregarMapaDeTimes();
  return mapa.find((t) => normName(t.teamName) === alvo) ?? null;
}

/**
 * Plantel de fallback do time de uma partida, quando dá para saber de quem é.
 * Tenta o id externo (mais confiável) e depois o nome. `null` = sem mapa, e aí
 * NÃO serve plantel: preferimos vazio a arriscar o time errado.
 */
export async function plantelDoTimeDaPartida(ids: {
  externalTeamId?: string | null;
  teamName?: string | null;
}): Promise<FallbackPlayer[]> {
  const mapa = await carregarMapaDeTimes();
  const externo = String(ids.externalTeamId || "").trim();
  let time = externo ? mapa.find((t) => t.externalTeamId === externo) : undefined;
  if (!time && ids.teamName) time = mapa.find((t) => normName(t.teamName) === normName(ids.teamName!));
  if (!time) return [];
  return carregarPlantelFallback(time.teamKey);
}

/**
 * O ponto de entrada do Screener/Escalações: junta o que a API trouxe com o
 * fallback e devolve tudo junto, com a API na frente e intacta.
 *
 * Sem time mapeado, devolve só a API — jamais o plantel de um slot anônimo.
 */
export async function plantelComFallback<T extends ApiPlayerLike>(
  api: T[] | null | undefined,
  ids: { externalTeamId?: string | null; teamName?: string | null; teamKey?: string | null }
): Promise<MergeSquadResult<T>> {
  const temApi = Array.isArray(api) && api.some((p) => String(p?.name ?? "").trim());
  // API completa não precisa de fallback? Não dá para saber sem comparar —
  // então buscamos e deixamos o merge descartar o que já existe.
  const fallback = ids.teamKey
    ? await carregarPlantelFallback(ids.teamKey)
    : await plantelDoTimeDaPartida(ids);

  const resultado = mergeSquad(api, fallback);
  // `fonte` precisa refletir a realidade quando a API veio vazia e não há mapa.
  if (!temApi && !resultado.fallbackAdicionado) return { ...resultado, fonte: "api" };
  return resultado;
}

/**
 * Elenco base pronto para a tela, do time de uma partida (pelo nome ou id
 * externo). `null` quando o time não está mapeado ou não tem plantel.
 *
 * Não é escalação: é lista por posição para quando a API não publicou nada.
 */
export async function elencoBaseDoTimeDaPartida(ids: {
  externalTeamId?: string | null;
  teamName?: string | null;
}): Promise<ElencoBase | null> {
  const mapa = await carregarMapaDeTimes();
  const externo = String(ids.externalTeamId || "").trim();
  let time = externo ? mapa.find((t) => t.externalTeamId === externo) : undefined;
  if (!time && ids.teamName) time = mapa.find((t) => normName(t.teamName) === normName(ids.teamName!));
  if (!time) return null;

  const plantel = await carregarPlantelFallback(time.teamKey);
  return elencoBaseParaExibicao(time, plantel);
}
