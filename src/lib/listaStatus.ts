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
  live?: boolean | null;
  finished?: boolean | null;
};

/**
 * Estado normalizado de um jogo.
 *
 * Ordem das regras (a primeira que casa vence):
 *   1. `state` do provedor dizendo "in" ou "post" — é o dado mais fresco.
 *   2. `finished === true` sem estado utilizável: resultado existe, é post.
 *   3. `live === true` sem estado utilizável: está rolando.
 *   4. Qualquer outra coisa: agendado.
 *
 * O que importa é que um jogo NUNCA seja ao vivo e encerrado ao mesmo tempo —
 * antes ele entrava nos dois contadores e desaparecia da lista (que tira o ao
 * vivo do bloco do topo).
 */
export function estadoDoJogo(m: JogoStatusavel | null | undefined): EstadoJogo {
  const s = String(m?.state || "").toLowerCase();
  if (s === "in" || s === "post") return s;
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
