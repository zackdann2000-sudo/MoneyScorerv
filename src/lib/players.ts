/**
 * xG POR JOGADOR — cascata própria, separada da do time.
 *
 * POR QUE UM MÓDULO SÓ PARA ISSO
 * O `xgOfficial.ts` resolve "quanto este TIME cria"; aqui a pergunta é "quanto
 * ESTE jogador finaliza". São amostras diferentes (temporada inteira vs últimos
 * jogos), coberturas diferentes (só top-6 europeu tem dado público por jogador)
 * e consumidores diferentes (`playerPropsEngine.calibrarLambdaComXg`, via
 * `ctxXg.xgJogadorJogo`).
 *
 * A ORDEM (mesma lógica da cascata de time, em `xgCascade.ts`):
 *   1. Understat `playersData` — xG medido, temporada inteira, sem chave.
 *   2. API-Football por jogador — só se o Understat não cobrir a liga.
 *   3. sem dado -> `null`. O motor então usa a média observada, e o prop publica
 *      `fonteLambda: "media_jogador"` — ou seja, a UI consegue dizer que NÃO
 *      houve calibração por xG.
 *
 * O QUE ESTE MÓDULO NÃO FAZ
 * Não estima xG individual a partir de gols ou de finalizações. `xgJogadorJogo`
 * é medição ou é `null`; "gols × 0,8" seria um número inventado com cara de xG.
 */
import type { UnderstatPlayer } from "./understat";

/** Normalização local (mesma regra do resto do projeto). */
const normJogador = (s: string): string =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

export type XgJogador = {
  jogador: string;
  time: string;
  /** xG por jogo — o λ de calibração. */
  xgPorJogo: number;
  xgTotal: number;
  jogos: number;
  fonte: "understat";
};

/**
 * xG por jogo de um jogador específico.
 *
 * Casa por nome normalizado E, quando informado, dentro do time — dois
 * "Silva" em clubes diferentes não se confundem. Sem correspondência exata,
 * devolve `null` (o motor publica `media_jogador`).
 */
export function acharJogador(
  jogadores: UnderstatPlayer[],
  nome: string,
  time?: string | null
): UnderstatPlayer | null {
  const alvo = normJogador(nome);
  if (!alvo) return null;
  const doTime = String(time ?? "").trim() ? normJogador(String(time)) : null;

  const candidatos = jogadores.filter((j) => normJogador(j.player) === alvo);
  if (!candidatos.length) return null;
  if (!doTime) return candidatos[0];

  const noTime = candidatos.find((j) => normJogador(j.team) === doTime);
  return noTime ?? null;
}

/** Monta o objeto que o motor de props consome. `null` = sem xG individual. */
export function xgDoJogador(
  jogadores: UnderstatPlayer[],
  nome: string,
  time?: string | null
): XgJogador | null {
  const j = acharJogador(jogadores, nome, time);
  if (!j) return null;
  return {
    jogador: j.player,
    time: j.team,
    xgPorJogo: j.xgPorJogo,
    xgTotal: j.xgTotal,
    jogos: j.jogos,
    fonte: "understat",
  };
}


