/**
 * Ponte entre os números do servidor e o que a UI mostra (PURO).
 *
 * A aba de Props já entregava `PropCalculada` (probabilidade + hit rate). Agora
 * ela também entrega, para cada jogador:
 *
 *   • `formula`  — a probabilidade transparente com o breakdown componente a
 *                  componente (`playerPropsCalculator`);
 *   • `tags`     — selos reais (ex.: "Artilheiro da Liga"), quando existirem;
 *   • `indisponiveis` — os mercados que a fonte não publicou, para o card
 *                  aparecer apagado com "Indisponível na fonte" em vez de
 *                  desaparecer sem explicação.
 *
 * Nada aqui inventa dado: sem série na fonte, `calcularPropTransparente` devolve
 * `indisponivel: true` e a UI escreve a ausência.
 *
 * Sem rede, sem banco, sem import de runtime.
 */

import type { JogadorAmostra, Mercado, PropCalculada } from "./playerPropsEngine";
import { calcularPropTransparente, taxaLiga, type PropTransparente } from "./playerPropsCalculator";
import {
  MERCADOS_INDIVIDUAIS,
  montarRankingsJogadores,
  serieDoJogador,
  type JogadorRanking,
  type MercadoIndisponivel,
  type MercadoIndividual,
  type MercadoIndividualId,
  type ResultadoRankings,
} from "./playerStatsEngine";

export type PropComFormula = PropCalculada & {
  formula: PropTransparente;
  tags: string[];
};

export type CardVisivel = {
  mercado: Mercado;
  top: PropComFormula[];
};

export type RankingComFormula = {
  mercado: MercadoIndividual;
  itens: (JogadorRanking & { formula: PropTransparente })[];
};

/**
 * Probabilidade transparente de cada jogador em UM mercado.
 *
 * A baseline da "média da liga" é calculada uma vez sobre a piscina inteira
 * (todos os jogadores), então todo card compara o atleta contra a MESMA
 * referência. `serieOf` é o acesso à série do mercado — quem chama decide se é
 * `jogador.jogos.map(j => j[stat])` (props) ou `serieDoJogador` (ranking).
 */
export function formulasDoMercado(
  jogadores: JogadorAmostra[],
  linha: number,
  serieOf: (jogador: JogadorAmostra) => ReadonlyArray<number | null | undefined>,
): Record<string, PropTransparente> {
  const series = new Map<string, ReadonlyArray<number | null | undefined>>();
  for (const j of jogadores) series.set(j.id, serieOf(j));

  const baseline = taxaLiga([...series.values()], linha);

  const out: Record<string, PropTransparente> = {};
  for (const j of jogadores) {
    out[j.id] = calcularPropTransparente({
      jogadorId: j.id,
      nome: j.nome,
      time: j.time,
      linha,
      serieForma: series.get(j.id) ?? [],
      emCasa: j.lado === "home",
      taxaLiga: baseline?.taxa ?? null,
      amostraLiga: baseline?.amostra ?? 0,
    });
  }
  return out;
}

/** Propriedade do `StatKey` usada por um mercado individual (para deduplicar). */
const STAT_DO_MERCADO_INDIVIDUAL: Record<MercadoIndividualId, string> = {
  gols: "gols",
  assistencias: "assistencias",
  cartoes_amarelos: "cartoes",
  cartoes_vermelhos: "cartoes",
  desarmes: "desarmes",
  faltas_sofridas: "faltasSofridas",
  faltas_cometidas: "faltasCometidas",
  defesas: "defesas",
  finalizacoes: "finalizacoes",
  chutes_no_gol: "chutesNoGol",
};

/**
 * Mercados de CARTÃO POR COR. Eles nunca são deduplicados contra um card de
 * cartões: o total (amarelo + vermelho) não é o mesmo dado do split, então
 * "Cartões: 2,1/jogo" e "Amarelos: indisponível na fonte" convivem sem
 * contradição.
 */
const SPLIT_POR_COR: ReadonlySet<MercadoIndividualId> = new Set<MercadoIndividualId>([
  "cartoes_amarelos",
  "cartoes_vermelhos",
]);

/**
 * Decora os cards de props com a fórmula e os selos.
 *
 * `indisponiveis` traz os mercados que a fonte não publicou. Um mercado que já
 * aparece como card (porque a fonte publicou o TOTAL, ex.: cartões) continua
 * aparecendo; o split que falta (amarelos/vermelhos) entra na lista de
 * indisponíveis — os dois convivem, é informação diferente.
 */
export function anexarFormula(
  cards: ReadonlyArray<{ mercado: Mercado; top: PropCalculada[] }>,
  jogadores: JogadorAmostra[],
  opts: { tagsDe?: (jogador: JogadorAmostra) => string[] } = {},
): { cards: CardVisivel[]; indisponiveis: MercadoIndisponivel[] } {
  const porId = new Map(jogadores.map((j) => [j.id, j]));
  const statsComCard = new Set(cards.map((c) => c.mercado.stat as string));

  const visiveis: CardVisivel[] = cards.map(({ mercado, top }) => {
    const formulas = formulasDoMercado(jogadores, mercado.linha, (j) =>
      j.jogos.map((g) => g[mercado.stat] ?? null),
    );
    return {
      mercado,
      top: top.map((p) => ({
        ...p,
        formula:
          formulas[p.jogadorId] ??
          calcularPropTransparente({ jogadorId: p.jogadorId, nome: p.nome, time: p.time, linha: mercado.linha, serieForma: [] }),
        tags: (() => {
          const j = porId.get(p.jogadorId);
          return j && opts.tagsDe ? opts.tagsDe(j) : [];
        })(),
      })),
    };
  });

  const { indisponiveis } = montarRankingsJogadores(jogadores, opts.tagsDe ? { tagsDe: opts.tagsDe } : {});
  return {
    cards: visiveis,
    indisponiveis: indisponiveis.filter((i) =>
      SPLIT_POR_COR.has(i.id) ? true : !statsComCard.has(STAT_DO_MERCADO_INDIVIDUAL[i.id]),
    ),
  };
}

/**
 * Ranking por mercado COM a fórmula visível — o que o modal "Ver Top Jogadores"
 * do Raio-X Tático mostra.
 *
 * Mercados sem dado ficam em `indisponiveis` (o modal lista esses nomes em vez
 * de abrir uma tabela vazia).
 */
export function rankingsComFormula(
  jogadores: JogadorAmostra[],
  opts: { n?: number; tagsDe?: (jogador: JogadorAmostra) => string[]; minAmostra?: number } = {},
): { mercados: RankingComFormula[]; indisponiveis: MercadoIndisponivel[] } {
  const base: ResultadoRankings = montarRankingsJogadores(jogadores, {
    n: opts.n ?? 3,
    tagsDe: opts.tagsDe,
    minAmostra: opts.minAmostra,
  });

  const mercados: RankingComFormula[] = base.mercados.map(({ mercado, itens }) => {
    const formulas = formulasDoMercado(jogadores, mercado.linha, (j) => serieDoJogador(j, mercado.id));
    return {
      mercado,
      itens: itens.map((i) => ({
        ...i,
        formula:
          formulas[i.jogadorId] ??
          calcularPropTransparente({ jogadorId: i.jogadorId, nome: i.nome, time: i.time, linha: mercado.linha, serieForma: [] }),
      })),
    };
  });

  return { mercados, indisponiveis: base.indisponiveis };
}

/** Catálogo id → rótulo, usado pela UI para casar o botão do Raio-X com o mercado. */
export const ROTULO_MERCADO_INDIVIDUAL: Record<MercadoIndividualId, string> = MERCADOS_INDIVIDUAIS.reduce(
  (acc, m) => {
    acc[m.id] = m.rotulo;
    return acc;
  },
  {} as Record<MercadoIndividualId, string>,
);
