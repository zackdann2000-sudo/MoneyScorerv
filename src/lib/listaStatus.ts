/**
 * Recorte de status da grade de jogos — UMA fonte para o chip e para a lista.
 *
 * O bug que este módulo fecha: o contador do chip "Encerrados" e a lista logo
 * abaixo dele faziam o mesmo recorte com expressões diferentes (`m.finished`
 * num lugar, `m.state` no outro, payload de fornecedor sem a flag no terceiro).
 * Quando o dado vinha só com `state` — ou só com `finished` — os dois lados
 * discordavam e o chip mostrava 0 com a lista cheia.
 *
 * Regra única de verdade: `estadoDoJogo` traduz QUALQUER formato para
 * "pre" | "in" | "post". `FILTROS_STATUS` recorta por esse estado e
 * `contarStatus` conta com o MESMO recorte. Lista e contador não podem divergir
 * porque chamam as mesmas duas funções.
 *
 * Módulo puro (sem React, sem rede, sem banco): testável em `listaStatus.test.cjs`.
 */

export type EstadoJogo = "pre" | "in" | "post";
export type StatusFiltro = "all" | "live" | "post" | "pre";

export type JogoStatusavel = {
  state?: string | null;
  /** Vocabulário do hub (banco/sportmonks): "FT", "INPLAY_1ST_HALF", "NS"… */
  liveState?: string | null;
  live?: boolean | null;
  finished?: boolean | null;
};

/* Vocabulário do hub → estados finais/ao vivo. `FT_PEN` e `PEN` entram como
   final porque a disputa por pênaltis encerrou o jogo (o `ESTADOS_FINALIZADOS`
   de `hub/amostra` já contava assim; a tela de detalhe é que checava só
   FT/AET e mostrava um jogo decidido nos pênaltis como se não tivesse acabado). */
const HUB_FINAL = new Set(["FT", "AET", "FT_PEN", "PEN", "FULL_TIME", "FULL-TIME", "FINISHED"]);
const HUB_AO_VIVO = new Set([
  "INPLAY_1ST_HALF",
  "HT",
  "INPLAY_2ND_HALF",
  "ET",
  "INPLAY_ET",
  "PEN_LIVE",
  "IN",
  "LIVE",
]);

/**`liveState` do hub ("FT", "INPLAY_2ND_HALF", "NS"…) → pre | in | post. */
export function estadoDoHub(liveState: string | null | undefined): EstadoJogo {
  const h = String(liveState || "").toUpperCase();
  if (HUB_FINAL.has(h)) return "post";
  if (HUB_AO_VIVO.has(h)) return "in";
  return "pre";
}

/**
 * Estado normalizado de um jogo.
 *
 * Ordem das regras (a primeira que casa vence):
 *   1. `state` do provedor dizendo "in" ou "post" — é o dado mais fresco.
 *   2. `liveState` do hub (banco): "FT"/"AET" → post, "INPLAY_*"/"HT" → in.
 *   3. `finished === true` sem estado utilizável: resultado existe, é post.
 *   4. `live === true` sem estado utilizável: está rolando.
 *   5. Qualquer outra coisa: agendado.
 *
 * O que importa é que um jogo NUNCA seja ao vivo e encerrado ao mesmo tempo —
 * antes ele entrava nos dois contadores e desaparecia da lista (que tira o ao
 * vivo do bloco do topo).
 */
export function estadoDoJogo(m: JogoStatusavel | null | undefined): EstadoJogo {
  const s = String(m?.state || "").toLowerCase();
  if (s === "in" || s === "post") return s;
  if (m?.liveState) {
    const h = estadoDoHub(m.liveState);
    /* Um "pre" do hub é o default do banco — só vale se nenhuma flag disser
       outra coisa, então seguimos para as regras 3 e 4. */
    if (h !== "pre") return h;
  }
  if (m?.finished === true) return "post";
  if (m?.live === true) return "in";
  return "pre";
}

/**
 * Devolve o jogo com `state`, `live` e `finished` coerentes entre si.
 *
 * Toda linha que chega à tela passa por aqui (uma vez, no parse da resposta),
 * então o card, o bloco ao vivo e os contadores leem exatamente os mesmos
 * campos — e esses campos nunca se contradizem.
 */
export function normalizarStatus<T extends JogoStatusavel>(
  m: T,
): T & { state: EstadoJogo; live: boolean; finished: boolean } {
  const state = estadoDoJogo(m);
  return { ...m, state, live: state === "in", finished: state === "post" };
}

/** Predicado de cada chip. `all` não recorta nada. */
export const FILTROS_STATUS: Record<StatusFiltro, (m: JogoStatusavel) => boolean> = {
  all: () => true,
  live: (m) => estadoDoJogo(m) === "in",
  post: (m) => estadoDoJogo(m) === "post",
  pre: (m) => estadoDoJogo(m) === "pre",
};

/** Recorta a lista. É a MESMA função que `contarStatus` usa para contar. */
export function passaStatus(m: JogoStatusavel, status: StatusFiltro): boolean {
  return FILTROS_STATUS[status](m);
}

/* ---- leituras semânticas: o detalhe do jogo pergunta o mesmo que o chip ----
   Estas três são os próprios predicados de `FILTROS_STATUS`, não cópias — é o
   que impede a tela de detalhe de dizer "Encerrado" com a Home dizendo outra
   coisa. */
export const estaAoVivo = FILTROS_STATUS.live;
export const estaEncerrado = FILTROS_STATUS.post;
export const estaAgendado = FILTROS_STATUS.pre;

/**
 * Contadores dos chips.
 *
 * Conta pelo estado normalizado, então `contarStatus(rows)[f]` é sempre igual a
 * `rows.filter((m) => passaStatus(m, f)).length` — é essa igualdade que o teste
 * `listaStatus.test.cjs` trava.
 */
export function contarStatus<T extends JogoStatusavel>(rows: T[]): Record<StatusFiltro, number> {
  const out: Record<StatusFiltro, number> = { all: rows.length, live: 0, post: 0, pre: 0 };
  for (const m of rows) {
    const e = estadoDoJogo(m);
    if (e === "in") out.live++;
    else if (e === "post") out.post++;
    else out.pre++;
  }
  return out;
}
