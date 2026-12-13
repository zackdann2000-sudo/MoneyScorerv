/**
 * PADRÃO CONSISTENTE — varredura de consistência nos últimos 10–20 jogos de um time.
 *
 * Módulo 100% puro (sem banco, sem fetch, sem Next, sem acoplamento ao Poisson
 * de `model.ts`): recebe o histórico recente já carregado e identifica a
 * estatística/tendência relevante que mais se repetiu na janela.
 *
 * Regras de integridade (mesma linha de `frequencia.ts` e `tendencias.ts`):
 *  - `null`, `undefined`, `NaN` ou string vazia NUNCA viram `0` nem entram
 *    como falha no denominador (`total` = jogos com dado real naquela métrica).
 *  - Amostra abaixo do mínimo (`MIN_AMOSTRA_GERAL` = 8, `MIN_AMOSTRA_MANDO` = 5)
 *    é descartada — nunca publica "100%" baseado em 2 ou 3 jogos.
 *  - Só publica padrões com frequência >= `MIN_PCT_PADRAO` (70%).
 */

export type EscopoPadrao = "geral" | "casa" | "fora";

export type CategoriaPadrao =
  | "disciplina"
  | "posse"
  | "resultado"
  | "ataque"
  | "escanteios";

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
};

export type PadraoConsistente = {
  id: string;
  /** Título curto exibido no card (ex.: "10 ou mais faltas cometidas"). */
  titulo: string;
  categoria: CategoriaPadrao;
  escopo: EscopoPadrao;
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
  principal: PadraoConsistente | null;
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
  minPorcentagem?: number;
};

export const JANELA_PADRAO_MAX = 20;
export const MIN_AMOSTRA_GERAL = 8;
export const MIN_AMOSTRA_MANDO = 5;
export const MIN_PCT_PADRAO = 70;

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
 * Analisa os últimos 10–20 jogos de um time e retorna o padrão estatístico
 * relevante com maior frequência (mais eventuais alternativos).
 */
export function calcularPadraoConsistente(
  jogos: readonly JogoPadrao[],
  opts: OpcoesPadraoConsistente = {},
): ResultadoPadraoConsistente {
  const janelaMax = Math.max(1, Math.floor(opts.janelaMax ?? JANELA_PADRAO_MAX));
  const minGeral = Math.max(1, Math.floor(opts.minAmostraGeral ?? MIN_AMOSTRA_GERAL));
  const minMando = Math.max(1, Math.floor(opts.minAmostraMando ?? MIN_AMOSTRA_MANDO));
  const minPct = opts.minPorcentagem ?? MIN_PCT_PADRAO;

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
    principal: candidatos[0]?.padrao ?? null,
    alternativos: candidatos.slice(1, 3).map((c) => c.padrao),
    janelaAnalisada: cronologicos.length,
  };
}
