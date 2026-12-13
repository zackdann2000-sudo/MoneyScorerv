/**
 * PADRÃO CONSISTENTE — o "Top 1 Padrão de Ouro" dos últimos 20 jogos de um time.
 *
 * Módulo 100% puro (sem banco, sem fetch, sem Next, sem acoplamento ao Poisson
 * de `model.ts`): recebe o histórico recente já carregado e devolve UM único
 * padrão — o de maior frequência na janela. Não devolvemos lista: um card, uma
 * informação forte.
 *
 * Regras de integridade (mesma linha de `frequencia.ts` e `tendencias.ts`):
 *  - `null`, `undefined`, `NaN` ou string vazia NUNCA viram `0` nem entram
 *    como falha no denominador (`total` = jogos com dado real naquela métrica).
 *  - Amostra abaixo do mínimo (`MIN_AMOSTRA_GERAL` = 8, `MIN_AMOSTRA_MANDO` = 5)
 *    é descartada — nunca publica "100%" baseado em 2 ou 3 jogos.
 *
 * Corte em dois degraus (ver `escolherTop1`):
 *  1. Padrão de OURO  → frequência >= 80%.
 *  2. Senão, RESERVA  → o melhor que ainda chegue a >= 70%.
 *  3. Nada disso      → `principal = null` (a UI diz que não há padrão).
 */

export type EscopoPadrao = "geral" | "casa" | "fora";

export type CategoriaPadrao =
  | "disciplina"
  | "posse"
  | "resultado"
  | "ataque"
  | "escanteios"
  | "defesa";

/**
 * Recorte mínimo de um jogo histórico consumido pelo detector.
 * Estruturalmente compatível com `HistGame` e `JogoCompacto`.
 */
export type JogoPadrao = {
  date: string;
  home: boolean;
  gf: number | null;
  ga: number | null;
  htGf?: number | null;
  htGa?: number | null;
  fouls?: number | null;
  oppFouls?: number | null;
  poss?: number | null;
  corners?: number | null;
  oppCorners?: number | null;
  shots?: number | null;
  sot?: number | null;
  yellow?: number | null;
  red?: number | null;
  passPct?: number | null;
  /** Impedimentos — vem do boxscore (`offsides`), como em `HistGame`. */
  offsides?: number | null;
  oppOffsides?: number | null;
  /** Defesas do goleiro do próprio time (`saves`). */
  saves?: number | null;
  oppSaves?: number | null;
};

/**
 * `ouro` = >= 80% (o que o produto quer mostrar). `reserva` = 70–79%, o
 * melhor disponível quando o time não tem nenhum padrão de ouro.
 */
export type NivelPadrao = "ouro" | "reserva";

export type PadraoConsistente = {
  id: string;
  /** Título curto exibido no card (ex.: "10 ou mais faltas cometidas"). */
  titulo: string;
  categoria: CategoriaPadrao;
  escopo: EscopoPadrao;
  /** Degrau do corte: 80%+ (`ouro`) ou o fallback de 70%+ (`reserva`). */
  nivel: NivelPadrao;
  acertos: number;
  total: number;
  /** Porcentagem inteira 0..100 (ex.: 100, 93). */
  porcentagem: number;
  /** Série cronológica (mais antigo → mais recente) para os indicadores visuais. */
  serie: (0 | 1)[];
  /** Média na métrica (quando numérica) nos jogos com dado, com 1 casa decimal. */
  media: number | null;
  unidade?: string;
  /** Descrição determinística pronta enquanto a IA Analista não for plugada. */
  descricaoBase: string;
};

export type ResultadoPadraoConsistente = {
  /** O Top 1 — único padrão publicado. `null` quando não há nada >= 70%. */
  principal: PadraoConsistente | null;
  /**
   * @deprecated O produto passou a mostrar só o Top 1. O campo continua no
   * contrato (sempre vazio) para não quebrar consumidor antigo do JSON.
   */
  alternativos: PadraoConsistente[];
  janelaAnalisada: number;
};

export type OpcoesPadraoConsistente = {
  teamName?: string;
  /** Máximo de jogos recentes analisados (padrão 20). */
  janelaMax?: number;
  /** Lado do próximo jogo — habilita regras específicas de mando ("casa"/"fora"). */
  ladoProximoJogo?: "casa" | "fora";
  minAmostraGeral?: number;
  minAmostraMando?: number;
  /** Piso absoluto (degrau de reserva). Padrão 70. */
  minPorcentagem?: number;
  /** Corte do "Padrão de Ouro". Padrão 80. */
  minPorcentagemOuro?: number;
};

export const JANELA_PADRAO_MAX = 20;
export const MIN_AMOSTRA_GERAL = 8;
export const MIN_AMOSTRA_MANDO = 5;
/** Piso: abaixo disto o padrão nem é candidato (vira `null`). */
export const MIN_PCT_PADRAO = 70;
/** Corte do Top 1 "de ouro": é este que o produto quer publicar. */
export const MIN_PCT_OURO = 80;

type RegraPadrao = {
  id: string;
  titulo: string;
  fraseVerbo: string;
  categoria: CategoriaPadrao;
  escopo: EscopoPadrao;
  /** Peso editorial (1–3) para desempatar padrões com mesma taxa (ex.: 12+ > 10+). */
  peso: number;
  unidade?: string;
  /** Extrai valor numérico da métrica (quando aplicável, para calcular média). */
  valor?: (g: JogoPadrao) => number | null;
  /** Avalia se o jogo cumpriu o padrão (`null` = dado ausente → jogo ignorado). */
  avaliar: (g: JogoPadrao) => boolean | null;
};

type Candidato = {
  padrao: PadraoConsistente;
  taxa: number;
  peso: number;
  sequenciaAtual: number;
};

/* ----------------------------- helpers puros ----------------------------- */

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function fmtDecimalBR(v: number): string {
  return v.toFixed(1).replace(".", ",");
}

function textoEscopo(escopo: EscopoPadrao, total: number): string {
  if (escopo === "casa") return `Jogando em casa, nos últimos ${total} jogos`;
  if (escopo === "fora") return `Jogando fora, nos últimos ${total} jogos`;
  return `Nos últimos ${total} jogos com dado disponível`;
}

function montarDescricaoBase(
  teamName: string | undefined,
  regra: RegraPadrao,
  acertos: number,
  total: number,
  porcentagem: number,
  media: number | null,
): string {
  const nome = teamName?.trim() || "O time";
  const prefixo = textoEscopo(regra.escopo, total);
  const sufixoMedia =
    media != null && regra.unidade
      ? `, com média de ${fmtDecimalBR(media)} ${regra.unidade}`
      : "";
  return `${prefixo}, ${nome} ${regra.fraseVerbo} em ${acertos} de ${total} partidas (${porcentagem}%)${sufixoMedia}.`;
}

function contarSequenciaAtual(serieCronologica: readonly (0 | 1)[]): number {
  let k = 0;
  for (let i = serieCronologica.length - 1; i >= 0; i--) {
    if (serieCronologica[i] !== 1) break;
    k++;
  }
  return k;
}

/** Constrói regra numérica "valor >= limite" (ou estrito "> limite"). */
function regraLimiar(opts: {
  id: string;
  titulo: string;
  fraseVerbo: string;
  categoria: CategoriaPadrao;
  escopo?: EscopoPadrao;
  peso: number;
  unidade: string;
  limite: number;
  estrito?: boolean;
  extrair: (g: JogoPadrao) => number | null;
}): RegraPadrao {
  const { estrito = false, extrair, limite } = opts;
  return {
    id: opts.id,
    titulo: opts.titulo,
    fraseVerbo: opts.fraseVerbo,
    categoria: opts.categoria,
    escopo: opts.escopo ?? "geral",
    peso: opts.peso,
    unidade: opts.unidade,
    valor: extrair,
    avaliar: (g) => {
      const v = extrair(g);
      if (v == null) return null;
      return estrito ? v > limite : v >= limite;
    },
  };
}

/* ------------------------- catálogo curado de regras ------------------------- */

const REGRAS_PADRAO: readonly RegraPadrao[] = [
  // Disciplina (faltas e cartões)
  regraLimiar({
    id: "fouls_12_plus",
    titulo: "12 ou mais faltas cometidas",
    fraseVerbo: "cometeu 12 ou mais faltas",
    categoria: "disciplina",
    peso: 3,
    unidade: "faltas/jogo",
    limite: 12,
    extrair: (g) => num(g.fouls),
  }),
  regraLimiar({
    id: "fouls_10_plus",
    titulo: "10 ou mais faltas cometidas",
    fraseVerbo: "cometeu 10 ou mais faltas",
    categoria: "disciplina",
    peso: 2,
    unidade: "faltas/jogo",
    limite: 10,
    extrair: (g) => num(g.fouls),
  }),
  regraLimiar({
    id: "opp_fouls_10_plus",
    titulo: "Sofreu 10 ou mais faltas",
    fraseVerbo: "sofreu 10 ou mais faltas",
    categoria: "disciplina",
    peso: 2,
    unidade: "faltas sofridas/jogo",
    limite: 10,
    extrair: (g) => num(g.oppFouls),
  }),
  regraLimiar({
    id: "cards_2_plus",
    titulo: "2 ou mais cartões recebidos",
    fraseVerbo: "recebeu 2 ou mais cartões",
    categoria: "disciplina",
    peso: 2,
    unidade: "cartões/jogo",
    limite: 2,
    extrair: (g) => {
      const y = num(g.yellow);
      if (y == null) return null;
      return y + (num(g.red) ?? 0);
    },
  }),
  regraLimiar({
    id: "cards_3_plus",
    titulo: "3 ou mais cartões recebidos",
    fraseVerbo: "recebeu 3 ou mais cartões",
    categoria: "disciplina",
    peso: 3,
    unidade: "cartões/jogo",
    limite: 3,
    extrair: (g) => {
      const y = num(g.yellow);
      if (y == null) return null;
      return y + (num(g.red) ?? 0);
    },
  }),
  regraLimiar({
    id: "opp_fouls_12_plus",
    titulo: "Sofreu 12 ou mais faltas",
    fraseVerbo: "sofreu 12 ou mais faltas",
    categoria: "disciplina",
    peso: 3,
    unidade: "faltas sofridas/jogo",
    limite: 12,
    extrair: (g) => num(g.oppFouls),
  }),
  regraLimiar({
    id: "offsides_3_plus",
    titulo: "3 ou mais impedimentos",
    fraseVerbo: "caiu em 3 ou mais impedimentos",
    categoria: "ataque",
    peso: 2,
    unidade: "impedimentos/jogo",
    limite: 3,
    extrair: (g) => num(g.offsides),
  }),
  regraLimiar({
    id: "saves_4_plus",
    titulo: "Goleiro com 4 ou mais defesas",
    fraseVerbo: "teve 4 ou mais defesas do goleiro",
    categoria: "defesa",
    peso: 2,
    unidade: "defesas/jogo",
    limite: 4,
    extrair: (g) => num(g.saves),
  }),

  // Posse e controle
  regraLimiar({
    id: "poss_gt_55",
    titulo: "Posse de bola acima de 55%",
    fraseVerbo: "teve posse de bola acima de 55%",
    categoria: "posse",
    peso: 3,
    unidade: "% de posse",
    limite: 55,
    estrito: true,
    extrair: (g) => num(g.poss),
  }),
  regraLimiar({
    id: "poss_gt_60",
    titulo: "Posse de bola acima de 60%",
    fraseVerbo: "teve posse de bola acima de 60%",
    categoria: "posse",
    /* Peso 4: corte mais específico que o de 55% — mesma regra do 12+ > 10+. */
    peso: 4,
    unidade: "% de posse",
    limite: 60,
    estrito: true,
    extrair: (g) => num(g.poss),
  }),
  regraLimiar({
    id: "poss_gt_50",
    titulo: "Posse de bola acima de 50%",
    fraseVerbo: "teve posse de bola acima de 50%",
    categoria: "posse",
    peso: 2,
    unidade: "% de posse",
    limite: 50,
    estrito: true,
    extrair: (g) => num(g.poss),
  }),
  regraLimiar({
    id: "pass_pct_80",
    titulo: "Precisão de passe de 80%+",
    fraseVerbo: "atingiu 80% ou mais de precisão nos passes",
    categoria: "posse",
    peso: 2,
    unidade: "% de acerto",
    limite: 80,
    extrair: (g) => num(g.passPct),
  }),

  // Resultado e mando
  {
    id: "unbeaten_home",
    titulo: "Não perdeu jogando em casa",
    fraseVerbo: "não perdeu",
    categoria: "resultado",
    escopo: "casa",
    peso: 3,
    avaliar: (g) => {
      if (!g.home) return null;
      const gf = num(g.gf);
      const ga = num(g.ga);
      return gf != null && ga != null ? gf >= ga : null;
    },
  },
  {
    id: "win_home",
    titulo: "Venceu jogando em casa",
    fraseVerbo: "venceu",
    categoria: "resultado",
    escopo: "casa",
    peso: 3,
    avaliar: (g) => {
      if (!g.home) return null;
      const gf = num(g.gf);
      const ga = num(g.ga);
      return gf != null && ga != null ? gf > ga : null;
    },
  },
  {
    id: "scored_home",
    titulo: "Marcou gol jogando em casa",
    fraseVerbo: "marcou ao menos 1 gol",
    categoria: "resultado",
    escopo: "casa",
    peso: 2,
    unidade: "gols/jogo em casa",
    valor: (g) => (g.home ? num(g.gf) : null),
    avaliar: (g) => {
      if (!g.home) return null;
      const gf = num(g.gf);
      return gf != null ? gf >= 1 : null;
    },
  },
  {
    id: "unbeaten_away",
    titulo: "Não perdeu jogando fora",
    fraseVerbo: "não perdeu",
    categoria: "resultado",
    escopo: "fora",
    peso: 3,
    avaliar: (g) => {
      if (g.home) return null;
      const gf = num(g.gf);
      const ga = num(g.ga);
      return gf != null && ga != null ? gf >= ga : null;
    },
  },
  {
    id: "scored_away",
    titulo: "Marcou gol jogando fora",
    fraseVerbo: "marcou ao menos 1 gol",
    categoria: "resultado",
    escopo: "fora",
    peso: 2,
    unidade: "gols/jogo fora",
    valor: (g) => (!g.home ? num(g.gf) : null),
    avaliar: (g) => {
      if (g.home) return null;
      const gf = num(g.gf);
      return gf != null ? gf >= 1 : null;
    },
  },
  {
    id: "unbeaten_overall",
    titulo: "Não perdeu na sequência recente",
    fraseVerbo: "saiu sem derrota",
    categoria: "resultado",
    escopo: "geral",
    peso: 2,
    avaliar: (g) => {
      const gf = num(g.gf);
      const ga = num(g.ga);
      return gf != null && ga != null ? gf >= ga : null;
    },
  },
  {
    id: "scored_1_plus",
    titulo: "Marcou ao menos 1 gol",
    fraseVerbo: "marcou pelo menos 1 gol",
    categoria: "resultado",
    escopo: "geral",
    peso: 1,
    unidade: "gols/jogo",
    valor: (g) => num(g.gf),
    avaliar: (g) => {
      const gf = num(g.gf);
      return gf != null ? gf >= 1 : null;
    },
  },
  {
    id: "ht_goal_1_plus",
    titulo: "Marcou gol no 1º tempo",
    fraseVerbo: "marcou no 1º tempo",
    categoria: "resultado",
    escopo: "geral",
    peso: 2,
    unidade: "gols no 1ºT",
    valor: (g) => num(g.htGf),
    avaliar: (g) => {
      const ht = num(g.htGf);
      return ht != null ? ht >= 1 : null;
    },
  },
  {
    id: "match_over_15",
    titulo: "Jogos com 2 ou mais gols",
    fraseVerbo: "teve partidas com 2 ou mais gols no placar",
    categoria: "resultado",
    escopo: "geral",
    peso: 1,
    unidade: "gols totais/jogo",
    valor: (g) => {
      const gf = num(g.gf);
      const ga = num(g.ga);
      return gf != null && ga != null ? gf + ga : null;
    },
    avaliar: (g) => {
      const gf = num(g.gf);
      const ga = num(g.ga);
      return gf != null && ga != null ? gf + ga >= 2 : null;
    },
  },
  {
    id: "btts_yes",
    titulo: "Ambas as equipes marcaram",
    fraseVerbo: "participou de jogos com ambas marcando",
    categoria: "resultado",
    escopo: "geral",
    peso: 2,
    avaliar: (g) => {
      const gf = num(g.gf);
      const ga = num(g.ga);
      return gf != null && ga != null ? gf >= 1 && ga >= 1 : null;
    },
  },

  // Escanteios e ataque
  regraLimiar({
    id: "corners_5_plus",
    titulo: "5 ou mais escanteios a favor",
    fraseVerbo: "cobrou 5 ou mais escanteios",
    categoria: "escanteios",
    peso: 3,
    unidade: "escanteios/jogo",
    limite: 5,
    extrair: (g) => num(g.corners),
  }),
  regraLimiar({
    id: "corners_4_plus",
    titulo: "4 ou mais escanteios a favor",
    fraseVerbo: "cobrou 4 ou mais escanteios",
    categoria: "escanteios",
    peso: 2,
    unidade: "escanteios/jogo",
    limite: 4,
    extrair: (g) => num(g.corners),
  }),
  regraLimiar({
    id: "opp_corners_5_plus",
    titulo: "Cedeu 5 ou mais escanteios",
    fraseVerbo: "cedeu 5 ou mais escanteios ao adversário",
    categoria: "escanteios",
    peso: 2,
    unidade: "escanteios cedidos/jogo",
    limite: 5,
    extrair: (g) => num(g.oppCorners),
  }),
  regraLimiar({
    id: "shots_12_plus",
    titulo: "12 ou mais finalizações",
    fraseVerbo: "finalizou 12 ou mais vezes",
    categoria: "ataque",
    peso: 3,
    unidade: "finalizações/jogo",
    limite: 12,
    extrair: (g) => num(g.shots),
  }),
  regraLimiar({
    id: "shots_10_plus",
    titulo: "10 ou mais finalizações",
    fraseVerbo: "finalizou 10 ou mais vezes",
    categoria: "ataque",
    peso: 2,
    unidade: "finalizações/jogo",
    limite: 10,
    extrair: (g) => num(g.shots),
  }),
  regraLimiar({
    id: "sot_4_plus",
    titulo: "4 ou mais chutes no gol",
    fraseVerbo: "acertou 4 ou mais chutes no gol",
    categoria: "ataque",
    peso: 3,
    unidade: "chutes no gol/jogo",
    limite: 4,
    extrair: (g) => num(g.sot),
  }),
  regraLimiar({
    id: "sot_3_plus",
    titulo: "3 ou mais chutes no gol",
    fraseVerbo: "acertou 3 ou mais chutes no gol",
    categoria: "ataque",
    peso: 2,
    unidade: "chutes no gol/jogo",
    limite: 3,
    extrair: (g) => num(g.sot),
  }),
];

/* ------------------------------- núcleo ------------------------------- */

function regraElegivel(regra: RegraPadrao, lado?: "casa" | "fora"): boolean {
  if (regra.escopo === "geral") return true;
  return lado != null && regra.escopo === lado;
}

/**
 * Top 1 em dois degraus: primeiro tenta o "Padrão de Ouro" (>= 80%); se o
 * time não tiver nenhum, aceita o melhor da faixa de reserva (>= 70%).
 * `candidatos` já vem ordenado por `compararCandidatos`.
 */
function escolherTop1(
  candidatos: readonly Candidato[],
  pctOuro: number,
): PadraoConsistente | null {
  const ouro = candidatos.find((c) => c.padrao.porcentagem >= pctOuro);
  const escolhido = ouro ?? candidatos[0];
  if (!escolhido) return null;
  return {
    ...escolhido.padrao,
    nivel: escolhido.padrao.porcentagem >= pctOuro ? "ouro" : "reserva",
  };
}

function compararCandidatos(a: Candidato, b: Candidato): number {
  const taxaA = Math.round(a.taxa * 10000);
  const taxaB = Math.round(b.taxa * 10000);
  if (taxaB !== taxaA) return taxaB - taxaA;
  if (b.peso !== a.peso) return b.peso - a.peso;
  if (b.padrao.total !== a.padrao.total) return b.padrao.total - a.padrao.total;
  if (b.sequenciaAtual !== a.sequenciaAtual) return b.sequenciaAtual - a.sequenciaAtual;
  return a.padrao.id.localeCompare(b.padrao.id);
}

/**
 * Analisa até 20 jogos recentes de um time e retorna SÓ o padrão de maior
 * frequência (Top 1 Padrão de Ouro; fallback para 70%+; senão `null`).
 */
export function calcularPadraoConsistente(
  jogos: readonly JogoPadrao[],
  opts: OpcoesPadraoConsistente = {},
): ResultadoPadraoConsistente {
  const janelaMax = Math.max(1, Math.floor(opts.janelaMax ?? JANELA_PADRAO_MAX));
  const minGeral = Math.max(1, Math.floor(opts.minAmostraGeral ?? MIN_AMOSTRA_GERAL));
  const minMando = Math.max(1, Math.floor(opts.minAmostraMando ?? MIN_AMOSTRA_MANDO));
  const minPct = opts.minPorcentagem ?? MIN_PCT_PADRAO;
  const pctOuro = Math.max(minPct, opts.minPorcentagemOuro ?? MIN_PCT_OURO);

  // Ordena do mais recente para o mais antigo para recortar a janela, depois
  // coloca a série em ordem cronológica (antigo → recente) para a UI.
  const recentes = [...jogos]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, janelaMax);
  const cronologicos = [...recentes].reverse();

  const candidatos: Candidato[] = [];

  for (const regra of REGRAS_PADRAO) {
    if (!regraElegivel(regra, opts.ladoProximoJogo)) continue;

    const serie: (0 | 1)[] = [];
    const valores: number[] = [];

    for (const jogo of cronologicos) {
      const ok = regra.avaliar(jogo);
      if (ok == null) continue; // dado ausente não entra como 0 nem como erro
      serie.push(ok ? 1 : 0);
      if (regra.valor) {
        const v = regra.valor(jogo);
        if (v != null) valores.push(v);
      }
    }

    const total = serie.length;
    const minimo = regra.escopo === "geral" ? minGeral : minMando;
    if (total < minimo) continue;

    const acertos = serie.reduce<number>((s, v) => s + v, 0);
    const taxa = acertos / total;
    const porcentagem = Math.round(taxa * 100);
    if (porcentagem < minPct) continue;

    const media = valores.length
      ? +(valores.reduce((s, v) => s + v, 0) / valores.length).toFixed(1)
      : null;

    candidatos.push({
      taxa,
      peso: regra.peso,
      sequenciaAtual: contarSequenciaAtual(serie),
      padrao: {
        id: regra.id,
        titulo: regra.titulo,
        categoria: regra.categoria,
        escopo: regra.escopo,
        acertos,
        total,
        porcentagem,
        /* Reescrito por `escolherTop1`, que é quem decide o degrau. */
        nivel: "reserva",
        serie,
        media,
        unidade: regra.unidade,
        descricaoBase: montarDescricaoBase(
          opts.teamName,
          regra,
          acertos,
          total,
          porcentagem,
          media,
        ),
      },
    });
  }

  candidatos.sort(compararCandidatos);

  return {
    principal: escolherTop1(candidatos, pctOuro),
    /* Não publicamos lista: o produto quer só o Top 1. Campo mantido vazio
       por compatibilidade do contrato JSON. */
    alternativos: [],
    janelaAnalisada: cronologicos.length,
  };
}
