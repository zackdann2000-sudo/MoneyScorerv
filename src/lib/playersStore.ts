/**
 * Acesso a dados do xG por jogador (Understat + Neon).
 *
 * POR QUE SEPARADO DE `players.ts`: aquele módulo é PURO (seleção por nome,
 * montagem do objeto de calibração) e por isso pode ser testado em unidade sem
 * banco. Este aqui importa `@/db` e `understatStore`, então fica de fora do
 * runner — mesmo corte de `understat.ts` vs `understatStore.ts`.
 */
import type { UnderstatPlayer } from "./understat";
import { lerUnderstatJogadoresComCache } from "./understatStore";
import { ligaUnderstatPara, temporadaUnderstat } from "./xgCascade";
import { xgDoJogador, type XgJogador } from "./players";

/**
 * Lista de jogadores da liga (Understat), cache de 12h.
 * `null` quando a liga não é do Understat, o site está fora ou o cache está
 * vazio — o chamador então publica `media_jogador`.
 */
export async function jogadoresUnderstat(
  liga: string | null | undefined,
  season: number = temporadaUnderstat()
): Promise<UnderstatPlayer[] | null> {
  const slug = ligaUnderstatPara(liga);
  if (!slug) return null;
  return lerUnderstatJogadoresComCache(slug, season);
}

/** xG do jogador em uma chamada: carrega a liga (cache 12h) e seleciona. */
export async function xgJogadorDaPartida(input: {
  liga: string | null | undefined;
  jogador: string;
  time?: string | null;
  season?: number;
}): Promise<XgJogador | null> {
  const jogadores = await jogadoresUnderstat(input.liga, input.season ?? temporadaUnderstat());
  if (!jogadores?.length) return null;
  return xgDoJogador(jogadores, input.jogador, input.time);
}
