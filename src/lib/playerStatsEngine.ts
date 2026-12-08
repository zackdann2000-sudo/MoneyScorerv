/**
 * Terminal de Análise Individual — rankings por mercado (PURO).
 *
 * Pega a MESMA amostra normalizada de jogadores que a aba de Props já monta
 * (`JogadorAmostra[]`, vinda do histórico por time: ESPN ou API-Football) e
 * devolve, para cada mercado, o Top N de cada equipe.
 *
 * ============================ REGRA DE OURO ================================
 * Métrica que a fonte não publicou para NENHUM jogador da amostra NÃO vira
 * ranking vazio nem média zero: o mercado sai da lista de `mercados` e entra em
 * `indisponiveis` com `motivo: "fonte_sem_dado"`. A UI escreve "Indisponível".
 *
 * O mesmo vale para o SPLIT de cartões: `amarelos`/`vermelhos` só existem
 * quando a fonte publica as duas colunas separadas. Se ela só manda o total
 * (`cartoes`), o total não é dividido "no chute" — os dois mercados de cor
 * ficam indisponíveis.
 *
 * Este módulo não estima nada: `media` é média ponderada por recência dos jogos
 * reais, `frequencia` é a fração de jogos em que o evento aconteceu.
 */

import {
  ehGoleiro,
  mediaPonderada,
  pesosRecencia,
  type JogadorAmostra,
  type JogoValores,
} from "./playerPropsEngine";

/** Os 10 mercados do Terminal de Análise Individual. */
export type MercadoIndividualId =
  | "gols"
  | "assistencias"
  | "cartoes_amarelos"
  | "cartoes_vermelhos"
  | "desarmes"
  | "faltas_sofridas"
  | "faltas_cometidas"
  | "defesas"
  | "finalizacoes"
  | "chutes_no_gol";

export type MercadoIndividual = {
  id: MercadoIndividualId;
  rotulo: string;
  icone: string;
  /** Linha de referência do "Over" (0.5/1.5/2.5). Só referência, não previsão. */
  linha: number;
  /** Só goleiros concorrem (defesas). */
  soGoleiros?: boolean;
  /** Uma linha de contexto para o card. */
  descricao: string;
};

/**
 * Catálogo dos 10 mercados pedidos pelo produto.
 *
 * A ordem é a de exibição: gols e assistências primeiro (os dois que o usuário
 * procura), depois disciplina, defesa e finalização.
 */
export const MERCADOS_INDIVIDUAIS: ReadonlyArray<MercadoIndividual> = [
  { id: "gols", rotulo: "Gols", icone: "⚽", linha: 0.5, descricao: "Média de gols por jogo na janela." },
  { id: "assistencias", rotulo: "Assistências", icone: "🅰️", linha: 0.5, descricao: "Média de assistências por jogo na janela." },
  { id: "cartoes_amarelos", rotulo: "Cartões amarelos", icone: "🟨", linha: 0.5, descricao: "Média de amarelos por jogo na janela." },
  { id: "cartoes_vermelhos", rotulo: "Cartões vermelhos", icone: "🟥", linha: 0.5, descricao: "Média de vermelhos por jogo na janela." },
  { id: "desarmes", rotulo: "Desarmes", icone: "🦶", linha: 1.5, descricao: "Média de desarmes por jogo na janela." },
  { id: "faltas_sofridas", rotulo: "Faltas sofridas", icone: "🛡️", linha: 1.5, descricao: "Média de faltas recebidas por jogo na janela." },
  { id: "faltas_cometidas", rotulo: "Faltas cometidas", icone: "🚫", linha: 1.5, descricao: "Média de faltas feitas por jogo na janela." },
  { id: "defesas", rotulo: "Defesas (goleiro)", icone: "🧤", linha: 2.5, soGoleiros: true, descricao: "Média de defesas por jogo — só goleiros." },
  { id: "finalizacoes", rotulo: "Finalizações", icone: "🎯", linha: 1.5, descricao: "Média de finalizações por jogo na janela." },
  { id: "chutes_no_gol", rotulo: "Chutes ao gol", icone: "🥅", linha: 0.5, descricao: "Média de chutes no alvo por jogo na janela." },
];

/**
 * De onde sai o número de cada mercado num jogo.
 *
 * Amarelos e vermelhos leem `j.amarelos`/`j.vermelhos` EXCLUSIVAMENTE: rol de
 * cartão não é divisível, então não existe fallback para `cartoes`.
 */
function valorDoJogo(jogo: JogoValores, id: MercadoIndividualId): number | null {
  const bruto =
    id === "cartoes_amarelos"
      ? jogo.amarelos
      : id === "cartoes_vermelhos"
        ? jogo.vermelhos
        : id === "chutes_no_gol"
          ? jogo.chutesNoGol
          : (jogo as Record<string, number | null | undefined>)[id];
  if (bruto == null) return null;
  const n = Number(bruto);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Série do mercado, um valor por jogo da janela (cronológica, `null` = jogo
 * sem o dado). Exportada porque a fórmula visível (`playerPropsCalculator`)
 * precisa exatamente desta leitura — duas implementações divergiriam.
 */
export function serieDoJogador(
  jogador: JogadorAmostra,
  id: MercadoIndividualId,
  janela = JANELA_RANKING,
): (number | null)[] {
  return jogador.jogos.slice(-Math.max(1, janela)).map((j) => valorDoJogo(j, id));
}

/** Um jogador ranqueado em um mercado. */
export type JogadorRanking = {
  jogadorId: string;
  nome: string;
  time: string;
  lado: "home" | "away";
  posicao: string;
  foto: string | null;
  /** Média ponderada por recência. `null` = nenhum jogo com o dado. */
  media: number | null;
  /** Soma na janela (para "12 gols em 10 jogos"). */
  total: number;
  /** Jogos da janela em que a fonte publicou ESTE dado. */
  amostra: number;
  /** Jogos que o jogador tem na janela (mesmo sem o dado do mercado). */
  jogosNaJanela: number;
  /** 0..1 — fração dos jogos com o dado em que o evento aconteceu. */
  frequencia: number | null;
  /** false → a UI escreve "Amostra insuficiente" em vez de mostrar a média. */
  suficiente: boolean;
  /** 0..1 relativo ao líder do mercado (nunca probabilidade). */
  barra: number;
  /** Linha de referência do mercado (Over). */
  linha: number;
  /** Tags reais (ex.: "Artilheiro da Liga"). Vazio quando não há fonte. */
  tags: string[];
};

export type RankingMercado = {
  mercado: MercadoIndividual;
  itens: JogadorRanking[];
  /** Quantos jogadores da amostra tinham o dado deste mercado. */
  jogadoresComDado: number;
};

/** Mercado que a fonte não entregou — a UI mostra "Indisponível", não um card. */
export type MercadoIndisponivel = {
  id: MercadoIndividualId;
  rotulo: string;
  icone: string;
  motivo: "fonte_sem_dado";
  /** Frase pronta para a tela. */
  texto: string;
};

export type ResultadoRankings = {
  mercados: RankingMercado[];
  indisponiveis: MercadoIndisponivel[];
};

export type OpcoesRankings = {
  /** Tamanho do Top por equipe (3..5). Default 5. */
  n?: number;
  /** Top N por equipe (true, default) ou Top N do confronto inteiro. */
  porLado?: boolean;
  /** Amostra mínima para `suficiente: true`. Default 3 (mesma régua do produto). */
  minAmostra?: number;
  /** Janela de jogos considerada. Default 10. */
  janela?: number;
  /** Tags por atleta (ex.: líderes da liga). `id` é o `jogadorId` da amostra. */
  tagsDe?: (jogador: JogadorAmostra) => string[];
};

/** Amostra mínima padrão — a mesma do motor de props (`MIN_AMOSTRA`). */
export const MIN_AMOSTRA_RANKING = 3;
/** Janela padrão: os últimos 10 jogos de cada atleta. */
export const JANELA_RANKING = 10;

function montarRanking(
  jogador: JogadorAmostra,
  mercado: MercadoIndividual,
  opts: Required<Pick<OpcoesRankings, "minAmostra" | "janela">>,
  tags: string[],
): JogadorRanking | null {
  const janela = jogador.jogos.slice(-opts.janela);
  const valores = janela.map((j) => valorDoJogo(j, mercado.id));
  const validos = valores.filter((v): v is number => v != null);
  if (!validos.length) return null;

  const media = mediaPonderada(valores, pesosRecencia(valores.length));
  const suficiente = validos.length >= opts.minAmostra && media != null;
  const frequencia = validos.filter((v) => v > 0).length / validos.length;

  return {
    jogadorId: jogador.id,
    nome: jogador.nome,
    time: jogador.time,
    lado: jogador.lado,
    posicao: jogador.posicao,
    foto: jogador.foto ?? null,
    media: media == null ? null : +media.toFixed(2),
    total: validos.reduce((s, v) => s + v, 0),
    amostra: validos.length,
    jogosNaJanela: janela.length,
    frequencia: +frequencia.toFixed(3),
    suficiente,
    barra: 0,
    linha: mercado.linha,
    tags,
  };
}

/** Barra relativa ao líder — só em quem tem amostra suficiente. */
function comBarras(itens: JogadorRanking[]): JogadorRanking[] {
  const max = itens.reduce((m, i) => (i.media != null && i.media > m ? i.media : m), 0);
  return itens.map((i) => ({
    ...i,
    barra: i.suficiente && i.media != null && max > 0 ? Math.min(1, i.media / max) : 0,
  }));
}

/**
 * Top N de cada mercado.
 *
 * Regras, na ordem:
 *   1. ninguém da amostra tem o dado → mercado em `indisponiveis` (regra de ouro);
 *   2. mercado de goleiro → só goleiros concorrem;
 *   3. média existe mas amostra < `minAmostra` → item entra com
 *      `suficiente: false` (a UI não mostra o número como se fosse leitura firme);
 *   4. empate de média desempata por amostra maior e depois por nome.
 */
export function montarRankingsJogadores(
  jogadores: JogadorAmostra[],
  opts: OpcoesRankings = {},
): ResultadoRankings {
  const n = Math.max(3, Math.min(5, Math.floor(opts.n ?? 5)));
  const porLado = opts.porLado ?? true;
  const minAmostra = Math.max(1, Math.floor(opts.minAmostra ?? MIN_AMOSTRA_RANKING));
  const janela = Math.max(1, Math.floor(opts.janela ?? JANELA_RANKING));

  const mercados: RankingMercado[] = [];
  const indisponiveis: MercadoIndisponivel[] = [];

  for (const mercado of MERCADOS_INDIVIDUAIS) {
    const elegiveis = mercado.soGoleiros ? jogadores.filter((j) => ehGoleiro(j.posicao)) : jogadores;

    const ordenar = (lista: JogadorAmostra[]) =>
      lista
        .map((j) => montarRanking(j, mercado, { minAmostra, janela }, opts.tagsDe?.(j) ?? []))
        .filter((r): r is JogadorRanking => r != null)
        .sort(
          (a, b) =>
            (b.media ?? -1) - (a.media ?? -1) || b.amostra - a.amostra || a.nome.localeCompare(b.nome),
        )
        .slice(0, n);

    const itens = porLado
      ? [
          ...ordenar(elegiveis.filter((j) => j.lado === "home")),
          ...ordenar(elegiveis.filter((j) => j.lado === "away")),
        ]
      : ordenar(elegiveis);

    const jogadoresComDado = elegiveis.filter((j) =>
      j.jogos.slice(-janela).some((g) => valorDoJogo(g, mercado.id) != null),
    ).length;

    if (!itens.length) {
      indisponiveis.push({
        id: mercado.id,
        rotulo: mercado.rotulo,
        icone: mercado.icone,
        motivo: "fonte_sem_dado",
        texto: `Indisponível: a fonte não publica ${mercado.rotulo.toLowerCase()} por jogador.`,
      });
      continue;
    }

    mercados.push({ mercado, itens: comBarras(itens), jogadoresComDado });
  }

  return { mercados, indisponiveis };
}

/**
 * Top N de UM mercado (atalho para a UI abrir o detalhe de um card).
 * Devolve `null` quando a fonte não tem o dado — nunca lista vazia fingindo ranking.
 */
export function rankingDoMercado(
  jogadores: JogadorAmostra[],
  id: MercadoIndividualId,
  opts: OpcoesRankings = {},
): RankingMercado | null {
  const r = montarRankingsJogadores(jogadores, opts);
  return r.mercados.find((m) => m.mercado.id === id) ?? null;
}
