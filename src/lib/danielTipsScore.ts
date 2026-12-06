/**
 * MATCHUP ENGINE — "Daniel Tips Score".
 *
 * Módulo PURO (sem banco, sem rede, sem `next`): recebe o histórico que o
 * chamador já carregou (`HistGame[]`) e devolve a MELHOR oportunidade do jogo
 * e a melhor aposta de cada lado.
 *
 * ## Regras que este arquivo não negocia
 *
 * 1. **Amostra mínima de 5 jogos.** Histórico curto não vira percentual — o
 *    mercado simplesmente não aparece (`MIN_JOGOS_MATCHUP`). Para o mercado de
 *    JOGO (escanteios totais, cartões totais…), os DOIS lados precisam de 5.
 * 2. **Nada é inventado.** `null` no histórico não é zero: `calcularFrequencia`
 *    (a conta compartilhada com tendências/screener) já descarta ausente. Se a
 *    métrica não tem 5 valores, ela não concorre.
 * 3. **A linha é a MAIOR que ainda bate o piso de acerto** (escada de linhas),
 *    não uma linha escolhida para inflar o número. Sem escada disponível, a
 *    métrica fica fora.
 * 4. **H2H confirma, não pontua.** O confronto direto da ESPN só traz placar
 *    (`normH2H` não tem estatística), então ele serve de confirmação para
 *    mercados de GOL e nunca empurra a nota de escanteios/cartões.
 *
 * O que este módulo NÃO faz: odd, EV, stake. Odd de referência é da Pinnacle
 * (`oddsPinnacle.ts`) e EV é do motor de valor — aqui só existe frequência
 * observada e honestidade sobre a amostra.
 */
import type { HistGame } from "./espn";
import { calcularFrequencia } from "./frequencia";
import { wilsonPct } from "./wilson";

/* ============================== contratos ============================== */

/** Piso de amostra. Abaixo disso o mercado NÃO aparece (regra de ouro do produto). */
export const MIN_JOGOS_MATCHUP = 5;

/** Acerto mínimo para uma linha entrar no páreo (mesma régua do motor de oportunidades). */
export const PISO_ACERTO = 0.7;

/** Escopo do número: um time ou o jogo somando os dois. */
export type Escopo = "casa" | "fora" | "jogo";

export type MetricaMatchup =
  | "gols"
  | "escanteios"
  | "cartoes"
  | "faltas"
  | "impedimentos"
  | "chutesNoGol";

export type Candidato = {
  metrica: MetricaMatchup;
  /** Nome legível para a UI ("Escanteios do jogo"). */
  rotulo: string;
  escopo: Escopo;
  linha: number;
  direcao: "over" | "under";
  /** Jogos da amostra que passaram a linha. */
  acertos: number;
  /** Jogos da amostra COM dado (nunca inclui ausente). */
  amostra: number;
  /** 0..100 (inteiro). */
  pct: number;
  /**
   * Intervalo de Wilson 95% em pontos percentuais (inteiros).
   * É o freio contra vender ruído como sinal: 80% em 10 jogos tem piso ~49%.
   */
  ic: { low: number; high: number } | null;
  /** Média por jogo da métrica na amostra (1 casa). */
  media: number;
  /** 0/1 antigo → recente, para as bolinhas da UI. */
  serie: (0 | 1)[];
  /**
   * TODAS as linhas da escada com o que cada uma daria (inclusive as que não
   * batem o piso). É o antídoto contra cherry-picking: o usuário vê que 5.5
   * foi escolhida porque 6.5 caiu, não porque deu mais vontade.
   */
  linhas: LinhaAvaliada[];
  /** Confirmação de H2H — só existe em mercado de gol. Nunca altera `pct`. */
  h2h?: { acertos: number; amostra: number } | null;
};

export type DanielTipsScore = {
  /** A Top 1 do jogo, ou `null` quando nada passou dos filtros. */
  top: Candidato | null;
  /** As demais candidatas ordenadas (para o "ver todas"). */
  alternativas: Candidato[];
  /** Amostra efetiva por lado (nº de jogos carregados). */
  amostra: { casa: number; fora: number; h2h: number };
  /** Métricas que existem mas ficaram fora por falta de amostra. */
  semAmostra: MetricaMatchup[];
};

export type MelhorApostaTime = {
  metrica: MetricaMatchup;
  rotulo: string;
  linha: number;
  direcao: "over" | "under";
  acertos: number;
  amostra: number;
  pct: number;
  /** IC de Wilson 95% em pontos percentuais — vai no tooltip do Raio-X. */
  ic: { low: number; high: number } | null;
  media: number;
};

/* =========================== escada de linhas =========================== */

/**
 * Linhas candidatas por métrica, da mais baixa para a mais alta. A função pega
 * a MAIS ALTA que ainda mantém `PISO_ACERTO` — e se nem a mais baixa chegar
 * lá, a métrica não aparece.
 */
const ESCADA: Record<MetricaMatchup, readonly number[]> = {
  gols: [0.5, 1.5, 2.5, 3.5],
  escanteios: [3.5, 4.5, 5.5, 6.5, 7.5],
  cartoes: [1.5, 2.5, 3.5, 4.5],
  faltas: [9.5, 10.5, 11.5, 12.5, 13.5],
  impedimentos: [0.5, 1.5, 2.5],
  chutesNoGol: [2.5, 3.5, 4.5, 5.5],
};

/** Escada do JOGO (os dois lados somados) — mesma ideia, linhas mais altas. */
const ESCADA_JOGO: Record<MetricaMatchup, readonly number[]> = {
  gols: [1.5, 2.5, 3.5, 4.5],
  escanteios: [7.5, 8.5, 9.5, 10.5, 11.5],
  cartoes: [2.5, 3.5, 4.5, 5.5, 6.5],
  faltas: [17.5, 19.5, 21.5, 23.5],
  impedimentos: [1.5, 2.5, 3.5, 4.5],
  chutesNoGol: [5.5, 6.5, 7.5, 8.5],
};

const ROTULO_TIME: Record<MetricaMatchup, string> = {
  gols: "Gols marcados",
  escanteios: "Escanteios",
  cartoes: "Cartões amarelos",
  faltas: "Faltas cometidas",
  impedimentos: "Impedimentos",
  chutesNoGol: "Chutes no gol",
};

const ROTULO_JOGO: Record<MetricaMatchup, string> = {
  gols: "Gols na partida",
  escanteios: "Escanteios do jogo",
  cartoes: "Cartões do jogo",
  faltas: "Faltas do jogo",
  impedimentos: "Impedimentos do jogo",
  chutesNoGol: "Chutes no gol do jogo",
};

const METRICAS: readonly MetricaMatchup[] = [
  "gols",
  "escanteios",
  "cartoes",
  "faltas",
  "impedimentos",
  "chutesNoGol",
];

/* ============================ leitura do dado ============================ */

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Valor da métrica num jogo, do ponto de vista de UM time. */
const CAMPO_TIME: Record<MetricaMatchup, (g: HistGame) => number | null> = {
  gols: (g) => num(g.gf),
  escanteios: (g) => num(g.corners),
  cartoes: (g) => num(g.yellow),
  faltas: (g) => num(g.fouls),
  impedimentos: (g) => num(g.offsides),
  chutesNoGol: (g) => num(g.sot),
};

/**
 * Valor da métrica somando os DOIS times no mesmo jogo.
 * `null` quando falta um dos lados — soma parcial viraria número inventado.
 */
const CAMPO_JOGO: Record<MetricaMatchup, (g: HistGame) => number | null> = {
  gols: (g) => num(g.gf) != null && num(g.ga) != null ? (g.gf as number) + (g.ga as number) : null,
  escanteios: (g) =>
    num(g.corners) != null && num(g.oppCorners) != null ? (g.corners as number) + (g.oppCorners as number) : null,
  cartoes: (g) =>
    num(g.yellow) != null && num(g.oppYellow) != null ? (g.yellow as number) + (g.oppYellow as number) : null,
  faltas: (g) => (num(g.fouls) != null && num(g.oppFouls) != null ? (g.fouls as number) + (g.oppFouls as number) : null),
  impedimentos: (g) =>
    num(g.offsides) != null && num(g.oppOffsides) != null
      ? (g.offsides as number) + (g.oppOffsides as number)
      : null,
  chutesNoGol: (g) => (num(g.sot) != null && num(g.oppSot) != null ? (g.sot as number) + (g.oppSot as number) : null),
};

function mediaDe(valores: readonly number[]): number {
  if (!valores.length) return 0;
  return Math.round((valores.reduce((s, v) => s + v, 0) / valores.length) * 10) / 10;
}

/**
 * Uma linha da escada já avaliada.
 * `passa` = bateu `PISO_ACERTO` (é o que decide se pode ser publicada).
 */
export type LinhaAvaliada = {
  linha: number;
  acertos: number;
  amostra: number;
  pct: number;
  passa: boolean;
};

/**
 * Avalia TODAS as linhas da escada para uma amostra.
 *
 * Devolve `[]` quando a amostra tem menos de `minimo` valores — quem chama não
 * recebe lista vazia por acaso, recebe vazio por falta de base.
 */
export function avaliarLinhas(
  valores: readonly (number | null | undefined)[],
  metrica: MetricaMatchup,
  escada: readonly number[] = ESCADA[metrica],
  minimo: number = MIN_JOGOS_MATCHUP,
): LinhaAvaliada[] {
  const limpos = valores.filter((v): v is number => v != null && Number.isFinite(v));
  if (limpos.length < minimo) return [];
  return escada.map((linha) => {
    const f = calcularFrequencia(limpos, linha, "over", { minAmostra: minimo });
    return {
      linha,
      acertos: f.hit,
      amostra: f.n,
      pct: f.pct ?? 0,
      passa: f.n > 0 && f.hit / f.n >= PISO_ACERTO,
    };
  });
}

/**
 * Melhor linha de uma métrica numa amostra de valores.
 *
 * Devolve `null` quando: a amostra tem menos de `MIN_JOGOS_MATCHUP` valores, ou
 * nenhuma linha da escada atinge `PISO_ACERTO`. Nunca "arredonda para cima".
 */
export function melhorLinha(
  valores: readonly (number | null | undefined)[],
  metrica: MetricaMatchup,
  escada: readonly number[] = ESCADA[metrica],
  minimo: number = MIN_JOGOS_MATCHUP,
): {
  linha: number;
  acertos: number;
  amostra: number;
  pct: number;
  media: number;
  serie: (0 | 1)[];
  linhas: LinhaAvaliada[];
} | null {
  const limpos = valores.filter((v): v is number => v != null && Number.isFinite(v));
  if (limpos.length < minimo) return null;

  const todas = avaliarLinhas(limpos, metrica, escada, minimo);
  const viaveis = todas.filter((l) => l.passa);
  if (!viaveis.length) return null;

  // escada é crescente: a última viável é a mais exigente (e a melhor).
  const best = viaveis[viaveis.length - 1];
  const f = calcularFrequencia(limpos, best.linha, "over", { minAmostra: minimo });
  return {
    linha: best.linha,
    acertos: best.acertos,
    amostra: best.amostra,
    pct: best.pct,
    media: mediaDe(limpos),
    serie: f.serie,
    linhas: todas,
  };
}

/** Todos os candidatos de um lado ("casa"/"fora") para as 6 métricas. */
export function candidatosDoTime(
  jogos: readonly HistGame[],
  escopo: "casa" | "fora",
  janela = 10,
): Candidato[] {
  if (jogos.length < MIN_JOGOS_MATCHUP) return [];
  const amostra = jogos.slice(0, janela);
  const out: Candidato[] = [];
  for (const metrica of METRICAS) {
    const valores = amostra.map(CAMPO_TIME[metrica]);
    const m = melhorLinha(valores, metrica);
    if (!m) continue;
    out.push({
      metrica,
      rotulo: ROTULO_TIME[metrica],
      escopo,
      direcao: "over",
      ...m,
      ic: wilsonPct(m.acertos, m.amostra),
    });
  }
  return out;
}

/**
 * Candidatos do JOGO (soma dos dois times). Exige amostra mínima dos DOIS
 * lados — metade da amostra não sustenta um total.
 */
export function candidatosDoJogo(
  casa: readonly HistGame[],
  fora: readonly HistGame[],
  janela = 10,
): Candidato[] {
  if (casa.length < MIN_JOGOS_MATCHUP || fora.length < MIN_JOGOS_MATCHUP) return [];
  const out: Candidato[] = [];
  for (const metrica of METRICAS) {
    const valores = [
      ...casa.slice(0, janela).map(CAMPO_JOGO[metrica]),
      ...fora.slice(0, janela).map(CAMPO_JOGO[metrica]),
    ];
    const m = melhorLinha(valores, metrica, ESCADA_JOGO[metrica], MIN_JOGOS_MATCHUP * 2);
    if (!m) continue;
    out.push({
      metrica,
      rotulo: ROTULO_JOGO[metrica],
      escopo: "jogo",
      direcao: "over",
      ...m,
      ic: wilsonPct(m.acertos, m.amostra),
    });
  }
  return out;
}

/** Ordena candidatos: acerto, depois amostra, depois linha mais exigente. */
export function ordenar(a: Candidato, b: Candidato): number {
  if (b.pct !== a.pct) return b.pct - a.pct;
  if (b.amostra !== a.amostra) return b.amostra - a.amostra;
  return b.linha - a.linha;
}

/**
 * H2H só tem PLACAR (a ESPN não manda estatística no confronto direto), então
 * a confirmação existe apenas para mercado de gol: quantos dos últimos
 * confrontos passaram a linha.
 */
function confirmacaoH2H(
  h2h: readonly { homeScore: number; awayScore: number }[] | undefined,
  linha: number,
): { acertos: number; amostra: number } | null {
  if (!h2h || h2h.length < MIN_JOGOS_MATCHUP) return null;
  const totais = h2h.map((g) => Number(g.homeScore ?? 0) + Number(g.awayScore ?? 0)).filter((v) => Number.isFinite(v));
  if (totais.length < MIN_JOGOS_MATCHUP) return null;
  const acertos = totais.filter((t) => t > linha).length;
  return { acertos, amostra: totais.length };
}

/* ============================== o motor ============================== */

export type EntradaMatchup = {
  casa: readonly HistGame[];
  fora: readonly HistGame[];
  /** Confronto direto — só placar (`normH2H`). */
  h2h?: readonly { homeScore: number; awayScore: number }[];
  janela?: number;
};

/**
 * Daniel Tips Score: monta todos os candidatos, confirma com H2H quando é
 * mercado de gol e devolve a Top 1 + as alternativas.
 *
 * Sem candidato que passe dos filtros, `top` é `null` e a UI diz "sem
 * oportunidade com base suficiente" — que é uma resposta, não um erro.
 */
export function danielTipsScore(entrada: EntradaMatchup): DanielTipsScore {
  const janela = entrada.janela ?? 10;
  const casa = entrada.casa ?? [];
  const fora = entrada.fora ?? [];

  const candidatos = [
    ...candidatosDoTime(casa, "casa", janela),
    ...candidatosDoTime(fora, "fora", janela),
    ...candidatosDoJogo(casa, fora, janela),
  ]
    .map((c) => (c.metrica === "gols" ? { ...c, h2h: confirmacaoH2H(entrada.h2h, c.linha) } : c))
    .sort(ordenar);

  const comDado = new Set(candidatos.map((c) => c.metrica));
  const semAmostra = METRICAS.filter((m) => !comDado.has(m));

  return {
    top: candidatos[0] ?? null,
    alternativas: candidatos.slice(1, 9),
    amostra: { casa: casa.length, fora: fora.length, h2h: entrada.h2h?.length ?? 0 },
    semAmostra,
  };
}

/**
 * Melhor aposta de UM time (o Raio-X individual). Mesmas 6 métricas, mesmo
 * piso de amostra, mesma escada — só o escopo muda.
 *
 * `escopo` é o lado do time NO JOGO que está sendo analisado ("casa" ou
 * "fora"). Ele não muda a conta (a amostra é a mesma janela de 10 jogos); muda
 * só o rótulo que a tela usa para dizer de quem é o número.
 */
export function melhorApostaDoTime(
  jogos: readonly HistGame[],
  janela = 10,
  escopo: "casa" | "fora" = "casa",
): MelhorApostaTime | null {
  const melhor = candidatosDoTime(jogos, escopo, janela).sort(ordenar)[0];
  if (!melhor) return null;
  return {
    metrica: melhor.metrica,
    rotulo: melhor.rotulo,
    linha: melhor.linha,
    direcao: melhor.direcao,
    acertos: melhor.acertos,
    amostra: melhor.amostra,
    pct: melhor.pct,
    ic: wilsonPct(melhor.acertos, melhor.amostra),
    media: melhor.media,
  };
}
