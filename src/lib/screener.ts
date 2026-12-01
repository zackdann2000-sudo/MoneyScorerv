import type { HistGame, Match } from "./espn";
import { calcularFrequencia, cronologico } from "./frequencia";

/* =============================================================================
   SCREENER — motor puro de "frequência por mercado" (contexto, NÃO previsão).

   Referência de produto: o Screener do Bet Detector (recon em
   .recon/betdetector/RELATORIO_DIFERENCIAL.md §4). A diferença é o que NÃO
   fazemos: aqui não existe probabilidade, não existe odd e não existe EV. O
   número publicado é sempre "em X dos últimos N jogos o mercado aconteceu".

   Regras não negociáveis desta lib:
   • `null` (dado ausente) NUNCA entra na conta como zero.
   • Cobertura menor que MIN_COBERTURA ⇒ mercado some da resposta, não vira 0%.
   • Sem banco, sem fetch, sem `Date.now()`: entra e sai por parâmetro (testável).
   ========================================================================== */

/** Amostra mínima para publicar um percentual. */
export const MIN_COBERTURA = 3;

/** Frequência mínima para o mercado "passar" no filtro. */
export const LIMIAR_PADRAO = 60;

export type Etapa = "A" | "B";

/** Lado da série: mandante joga em casa, visitante joga fora. */
export type Lado = "casa" | "fora";

export type MercadoScreener = {
  id: string;
  label: string;
  /** A = sai do schedule (placar). B = exige summary (cantos/cartões/impedimentos). */
  etapa: Etapa;
  /** Lados que precisam sustentar o mercado. */
  lados: Lado[];
  /** Peso no ranking do screener (não aparece como número na UI). */
  peso: number;
  /** Valor 0/1 do jogo (ou número bruto, comparado com `linha`). */
  valor: (g: HistGame) => number | null;
  /** Valor CEDIDO (adversário) por jogo, quando o mercado define — "feito vs cedido". */
  cedido?: (g: HistGame) => number | null;
  linha: number;
  /** Texto curto do que está sendo contado. */
  criterio: string;
};

/* Cartões do próprio time. Amarelo e vermelho podem faltar individualmente:
   se AMBOS faltarem, o jogo não tem dado (null). Um vermelho ausente com
   amarelo presente conta como 1 amarelo só — não inventamos o vermelho. */
const cartoesDoTime = (g: HistGame): number | null => {
  if (g.yellow == null && g.red == null) return null;
  return (g.yellow ?? 0) + (g.red ?? 0);
};

/** Cartões do ADVERSÁRIO no jogo (para o "cedido"). Mesma regra de null. */
const cartoesDoAdversario = (g: HistGame): number | null => {
  if (g.oppYellow == null && g.oppRed == null) return null;
  return (g.oppYellow ?? 0) + (g.oppRed ?? 0);
};

const gols1T = (g: HistGame): number | null =>
  g.htGf == null || g.htGa == null ? null : g.htGf + g.htGa;

export const MERCADOS: MercadoScreener[] = [
  { id: "btts", label: "Ambas marcam", etapa: "A", lados: ["casa", "fora"], peso: 3, linha: 0.5, criterio: "jogos em que os dois times marcaram", valor: (g) => (g.gf > 0 && g.ga > 0 ? 1 : 0) },
  { id: "over_1_5", label: "Over 1.5 gols", etapa: "A", lados: ["casa", "fora"], peso: 3, linha: 1.5, criterio: "jogos com 2 ou mais gols", valor: (g) => g.gf + g.ga },
  { id: "over_2_5", label: "Over 2.5 gols", etapa: "A", lados: ["casa", "fora"], peso: 2, linha: 2.5, criterio: "jogos com 3 ou mais gols", valor: (g) => g.gf + g.ga },
  { id: "cards_ambos_1_5", label: "Ambas 1.5+ cartões", etapa: "B", lados: ["casa", "fora"], peso: 2, linha: 1.5, criterio: "jogos em que o time levou 2+ cartões", valor: cartoesDoTime, cedido: cartoesDoAdversario },
  { id: "ht_over_0_5", label: "1º tempo 0.5+ gols", etapa: "A", lados: ["casa", "fora"], peso: 2, linha: 0.5, criterio: "jogos com gol no 1º tempo", valor: gols1T },
  { id: "visitante_ht_0_5", label: "Visitante 0.5+ gols no 1ºT", etapa: "A", lados: ["fora"], peso: 2, linha: 0.5, criterio: "jogos em que o visitante marcou no 1º tempo", valor: (g) => g.htGf },
  { id: "visitante_1_5", label: "Visitante 1.5+ gols", etapa: "A", lados: ["fora"], peso: 2, linha: 1.5, criterio: "jogos em que o visitante marcou 2+", valor: (g) => g.gf },
  { id: "casa_vence", label: "Mandante vence em casa", etapa: "A", lados: ["casa"], peso: 2, linha: 0.5, criterio: "jogos em casa em que o time venceu", valor: (g) => (g.res === "V" ? 1 : 0) },
  { id: "visitante_vence", label: "Visitante vence fora", etapa: "A", lados: ["fora"], peso: 2, linha: 0.5, criterio: "jogos fora em que o time venceu", valor: (g) => (g.res === "V" ? 1 : 0) },
  { id: "impedimentos_1_5", label: "Impedimentos 1.5+", etapa: "B", lados: ["casa", "fora"], peso: 1, linha: 1.5, criterio: "jogos em que o time teve 2+ impedimentos", valor: (g) => g.offsides, cedido: (g) => g.oppOffsides },
  { id: "cantos_time_4_5", label: "Escanteios do time 4.5+", etapa: "B", lados: ["casa", "fora"], peso: 2, linha: 4.5, criterio: "jogos em que o time teve 5+ escanteios", valor: (g) => g.corners, cedido: (g) => g.oppCorners },
  { id: "faltas_time", label: "Faltas do time", etapa: "B", lados: ["casa", "fora"], peso: 1, linha: 11.5, criterio: "faltas cometidas pelo time", valor: (g) => g.fouls, cedido: (g) => g.oppFouls },
  { id: "desarmes_time", label: "Desarmes do time", etapa: "B", lados: ["casa", "fora"], peso: 1, linha: 9.5, criterio: "desarmes do time", valor: (g) => g.tackles ?? null, cedido: (g) => g.oppTackles ?? null },
  { id: "saques_time", label: "Saques de linha do time", etapa: "B", lados: ["casa", "fora"], peso: 1, linha: 19.5, criterio: "saques de linha do time", valor: (g) => g.throwIns ?? null, cedido: (g) => g.oppThrowIns ?? null },
  { id: "cantos_jogo_9_5", label: "Escanteios do jogo 9.5+", etapa: "B", lados: ["casa", "fora"], peso: 1, linha: 9.5, criterio: "jogos com 10+ escanteios no total", valor: (g) => (g.corners == null || g.oppCorners == null ? null : g.corners + g.oppCorners) },
];

export const mercadosPorEtapa = (etapa: Etapa) => MERCADOS.filter((m) => m.etapa === etapa);

export type LadoAvaliado = {
  acertos: number;
  total: number;
  pct: number | null;
  /** 0/1 na ordem cronológica (mais antigo primeiro), para as bolinhas. */
  serie: (0 | 1)[];
  /** Quantos jogos da amostra tinham o dado (pode ser < amostra). */
  cobertura: number;
  /** A amostra caiu para "todos os jogos" porque o mando tinha < MIN_COBERTURA. */
  semMando?: boolean;
  /** Valores brutos por jogo (ordem cronológica, alinhados a `serie`). Base do MetricModal. */
  valores: number[];
  /** Valor cedido (adversário) por jogo; null quando o mercado/jogo não define. */
  valoresCedidos: (number | null)[];
  /** O jogo foi em casa para o time avaliado. */
  emCasa: boolean[];
};

export type MercadoAvaliado = {
  id: string;
  label: string;
  etapa: Etapa;
  criterio: string;
  linha: number;
  /** Só os lados exigidos pelo mercado. */
  lados: Partial<Record<Lado, LadoAvaliado>>;
  /** Menor pct entre os lados exigidos — é o número que manda no filtro. */
  pct: number | null;
  /** Passou do limiar em TODOS os lados exigidos. */
  aprovado: boolean;
  /**
   * Recorte "no campeonato": mandante jogando em casa × visitante fora.
   * `null`/ausente = base insuficiente ou recorte não pedido.
   */
  liga?: Recorte;
  /** Recorte "confronto direto": últimos N jogos entre os dois times. */
  h2h?: Recorte;
};

/** Contagem de um recorte: "em X de N jogos desta base o evento aconteceu". */
export type Recorte = {
  acertos: number;
  total: number;
  /** 0..100 — `null` quando a base tem menos de `MIN_COBERTURA` jogos com dado. */
  pct: number | null;
};

/**
 * Bases extras que a tela pede junto do número principal.
 *
 * Todas são contadas com o MESMO `valor` do mercado — nenhuma métrica nova é
 * inventada aqui: só muda a fatia de histórico (campeonato ou confronto direto).
 */
export type RecortesOpts = {
  /** Código da liga do jogo (ESPN) — liga `all` não tem recorte de campeonato. */
  liga?: string | null;
  /** Ids dos dois times, para achar os jogos entre eles dentro do histórico. */
  casaId?: string | null;
  foraId?: string | null;
  /** Quantos confrontos diretos olhar (padrão 5, a janela que o mercado usa). */
  h2hJogos?: number;
};

export type JogoAvaliado = {
  aprovados: string[];
  score: number;
  mercados: MercadoAvaliado[];
  /** Mercados pedidos que não puderam ser calculados (sem dado). */
  semDado: string[];
};

/** Ordena do mais antigo para o mais recente (a série de forma lê nessa ordem). */

/**
 * Avalia UM lado do confronto.
 * `lado` define o filtro de mando: casa ⇒ só jogos em casa; fora ⇒ só fora.
 */
export function avaliarLado(
  games: HistGame[],
  def: MercadoScreener,
  lado: Lado,
  opts: { mando?: "contexto" | "todos"; amostra?: number } = {}
): LadoAvaliado {
  const amostra = opts.amostra === 5 ? 5 : 10;
  const querMando = (opts.mando ?? "contexto") === "contexto";
  const base = cronologico(games).slice(-amostra);
  const doMando = querMando ? base.filter((g) => (lado === "casa" ? g.home : !g.home)) : base;
  /* Poucos jogos no mando pedido: cai para a amostra inteira e marca a flag —
     melhor publicar com o aviso do que esconder um time que só jogou 2 em casa. */
  const semMando = querMando && doMando.length < MIN_COBERTURA;
  const usados = semMando ? base : doMando;
  /** Valores brutos por jogo, alinhados com `serie` (mesmos jogos com dado). */
  const valores: number[] = [];
  /** Valor cedido (adversário) por jogo; null quando o mercado/jogo não tem. */
  const valoresCedidos: (number | null)[] = [];
  /** O jogo foi em casa para o time avaliado — base do filtro Casa/Fora do modal. */
  const emCasa: boolean[] = [];
  let cobertura = 0;
  for (const g of usados) {
    const v = def.valor(g);
    if (v == null) continue;
    cobertura++;
    valores.push(v);
    valoresCedidos.push(def.cedido ? def.cedido(g) : null);
    emCasa.push(g.home);
  }
  /* A conta de "quantos passaram" vive em `./frequencia` — não é reimplementada
     aqui. `linhas` (a série 0/1) sai da MESMA função que produz `acertos` e
     `pct`, então as bolinhas nunca discordam do número. */
  const freq = calcularFrequencia(valores, def.linha, "over", { minAmostra: MIN_COBERTURA });
  return {
    acertos: freq.hit,
    total: freq.n,
    pct: freq.pct,
    serie: freq.serie,
    cobertura,
    valores,
    valoresCedidos,
    emCasa,
    ...(semMando ? { semMando: true } : {}),
  };
}

/**
 * Conta o evento numa base já filtrada, do jogo mais recente para trás.
 *
 * `max` limita quantos jogos COM DADO entram na conta — jogo sem o dado na
 * fonte não consome a janela nem vira zero.
 */
function contar(base: HistGame[], def: MercadoScreener, max: number): Recorte {
  /* Coleta os `max` jogos COM dado (jogo sem o dado não consome a janela nem
     vira zero) e entrega a conta para `./frequencia`. */
  const ordenada = cronologico(base);
  const valores: number[] = [];
  for (let i = ordenada.length - 1; i >= 0 && valores.length < max; i--) {
    const v = def.valor(ordenada[i]);
    if (v == null) continue;
    valores.push(v);
  }
  const freq = calcularFrequencia(valores, def.linha, "over", { minAmostra: MIN_COBERTURA });
  return { acertos: freq.hit, total: freq.n, pct: freq.pct };
}

/**
 * Pior recorte entre os lados exigidos — o mesmo critério do `pct` principal.
 * Se algum lado não tem base, o recorte inteiro fica `null` (não esconde nada
 * com média: publicar metade do confronto seria número enganoso).
 */
function piorRecorte(partes: Recorte[]): Recorte | null {
  if (!partes.length) return null;
  if (partes.some((r) => r.pct == null)) return null;
  return partes.reduce((a, b) => {
    const pa = a.pct ?? 0;
    const pb = b.pct ?? 0;
    if (pb !== pa) return pb < pa ? b : a;
    /* Empate no pct: publica a base menor — a frase "X de N" fica mais
       conservadora e não sugere uma amostra que não existe. */
    return b.total < a.total ? b : a;
  });
}

/**
 * Recorte "no campeonato": mandante só em casa e visitante só fora, na liga do
 * jogo. É o mesmo recorte que o filtro de liga da casa costuma publicar.
 */
export function recorteLiga(
  casa: HistGame[],
  fora: HistGame[],
  def: MercadoScreener,
  liga: string,
  amostra: number = 10,
): Recorte | null {
  const partes: Recorte[] = def.lados.map((lado) => {
    const doLado = (lado === "casa" ? casa : fora).filter(
      (g) => g.league === liga && (lado === "casa" ? g.home : !g.home),
    );
    return contar(doLado, def, amostra);
  });
  return piorRecorte(partes);
}

/**
 * Recorte "confronto direto": últimos `max` jogos entre os dois times, em
 * qualquer competição e qualquer mando (o `valor` do mercado já cuida do lado).
 *
 * A base vem do histórico dos dois times: cada um carrega os jogos contra o
 * outro, e o resultado é o pior dos lados exigidos.
 */
export function recorteH2H(
  casa: HistGame[],
  fora: HistGame[],
  def: MercadoScreener,
  casaId: string,
  foraId: string,
  max: number = 5,
): Recorte | null {
  const partes: Recorte[] = def.lados.map((lado) => {
    const games = lado === "casa" ? casa : fora;
    const oppId = lado === "casa" ? foraId : casaId;
    return contar(
      games.filter((g) => g.opp?.id === oppId),
      def,
      max,
    );
  });
  return piorRecorte(partes);
}

/**
 * Avalia um confronto nos mercados pedidos.
 * `casa`/`fora` são os históricos do mandante e do visitante (qualquer ordem).
 */
export function avaliarJogo(
  casa: HistGame[],
  fora: HistGame[],
  opts: {
    mercados?: string[];
    etapa?: Etapa;
    limiar?: number;
    mando?: "contexto" | "todos";
    amostra?: number;
    /** Bases extras (campeonato e confronto direto) que a tela mostra na tabela. */
    recortes?: RecortesOpts;
  } = {},
): JogoAvaliado {
  const limiar = opts.limiar ?? LIMIAR_PADRAO;
  const quer = opts.mercados?.length ? MERCADOS.filter((m) => opts.mercados!.includes(m.id)) : mercadosPorEtapa(opts.etapa ?? "A");

  const mercados: MercadoAvaliado[] = [];
  const semDado: string[] = [];

  for (const def of quer) {
    const lados: Partial<Record<Lado, LadoAvaliado>> = {};
    for (const lado of def.lados) {
      lados[lado] = avaliarLado(lado === "casa" ? casa : fora, def, lado, opts);
    }
    const pcts = def.lados.map((l) => lados[l]!.pct).filter((p): p is number => p != null);
    if (pcts.length !== def.lados.length) {
      /* Um dos lados sem base suficiente: o mercado inteiro fica sem dado. */
      semDado.push(def.id);
      continue;
    }
    const pct = Math.min(...pcts);

    /* Recortes de apoio: campeonato (casa em casa × fora fora) e confronto
       direto. Só são calculados quando o chamador diz qual é a liga e quais
       são os times — sem isso, o campo simplesmente não existe. */
    const rec = opts.recortes;
    const liga =
      rec?.liga && rec.liga !== "all" ? recorteLiga(casa, fora, def, rec.liga, opts.amostra ?? 10) : null;
    const h2h =
      rec?.casaId && rec?.foraId
        ? recorteH2H(casa, fora, def, rec.casaId, rec.foraId, rec.h2hJogos ?? 5)
        : null;

    mercados.push({
      id: def.id,
      label: def.label,
      etapa: def.etapa,
      criterio: def.criterio,
      linha: def.linha,
      lados,
      pct,
      aprovado: pct >= limiar,
      ...(liga ? { liga } : {}),
      ...(h2h ? { h2h } : {}),
    });
  }

  const aprovados = mercados.filter((m) => m.aprovado);
  const score = +mercados
    .filter((m) => m.aprovado)
    .reduce((s, m) => {
      const def = MERCADOS.find((d) => d.id === m.id)!;
      return s + (m.pct! / 100 - 0.5) * def.peso;
    }, 0)
    .toFixed(3);

  return { aprovados: aprovados.map((m) => m.id), score, mercados, semDado };
}

/** Nome do confronto no formato da casa — usado no card do screener. */
export const nomeConfronto = (m: Match) => `${m.home.name} x ${m.away.name}`;
