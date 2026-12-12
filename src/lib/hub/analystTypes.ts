/**
 * TIPOS E NORMALIZADORES DA ARQUITETURA QUANTITATIVA (aba "IA Analista").
 *
 * Duas estruturas, uma para cada camada:
 *
 *  - `AnalistaInput`        — o JSON que vai para o QUANT (camada 1). Montado por
 *                             `buildAnalystInput` a partir do `Analysis` do motor.
 *  - `QuantAnalysis`        — o JSON que o QUANT devolve (MERCADO, TIMES,
 *                             MODELO, EDGE, CONFIANÇA, VEREDITO).
 *  - `TextoEditor`          — o texto da camada 2 já quebrado nos seis blocos.
 *
 * Por que normalizar em vez de confiar: LLM devolve tipo errado, chave faltando
 * ou "48%" onde pedimos 0.48. Nada disso pode chegar na tela nem quebrar o
 * parser da UI, então tudo passa por `normalizarQuant` / `lerTextoEditor`, que
 *  - nunca lançam,
 *  - devolvem `null`/`"indisponível"` onde o dado não veio (nunca um número
 *    inventado),
 *  - e reaplicam a regra do freio de mão: confiança < 60 → `sem_aposta`,
 *    independentemente do que o modelo tenha respondido.
 *
 * Módulo PURO (sem db, sem fetch, sem React) — testável em
 * `analystTypes.test.cjs`.
 */
import { CONFIANCA_MINIMA } from "../prompts/analystPrompts";

/* ===================== entrada do quant (camada 1) ===================== */

/** Uma linha de `hub_bookmaker_odd`, já recortada para o que o quant usa. */
export type OddDoInsumo = {
  mercado: string;
  selecao: string;
  casa: string;
  slug: string;
  odd: number;
  pick: boolean;
};

export type AnalistaInput = {
  gerado_em: string;
  liga: string | null;
  jogo: { casa: string; fora: string; data_hora: string | null };
  /** xG médio dos últimos 10 jogos (o mesmo `xgF`/`xgA` do motor). */
  xg_for_10: {
    casa: number | null;
    fora: number | null;
    xg_contra_casa: number | null;
    xg_contra_fora: number | null;
    cobertura: number | null;
    fonte: string | null;
  };
  modelo: {
    status: string;
    tipo: string;
    amostra: { casa: number; fora: number; media_liga: number | null };
    lambda_casa: number | null;
    lambda_fora: number | null;
    gols_esperados: number | null;
    prob_casa: number | null;
    prob_empate: number | null;
    prob_fora: number | null;
    over_2_5: number | null;
    under_2_5: number | null;
    btts: number | null;
    placares_provaveis: Array<{ placar: string; prob: number }>;
    cartoes_esperados: number | null;
    confianca: string | null;
  };
  mercado: {
    /** Casa de referência do insumo (Pinnacle quando ela cotou). */
    casa_referencia: string | null;
    /** `true` quando existe qualquer odd real para o jogo. */
    tem_odd: boolean;
    linhas: OddDoInsumo[];
    /** Linha de fechamento: quase nunca temos — vai null para virar lacuna. */
    fechamento: null;
  };
  forma: { casa: string | null; fora: string | null };
  descanso: {
    casa_dias: number | null;
    fora_dias: number | null;
    aviso: string | null;
  };
  arbitro: {
    nome: string | null;
    cartoes_por_jogo: number | null;
    amostra: number | null;
    fonte: string | null;
  };
  confronto_direto: {
    jogos: number;
    vitorias_casa: number;
    empates: number;
    vitorias_fora: number;
    media_gols: number | null;
  } | null;
  desfalques: string[];
  rotacao: string | null;
  ausencias: string[];
  /** Ajustes que o motor aplicou, em texto — o quant usa como alerta. */
  fatores: string[];
};

/* ===================== saída do quant (camada 1) ===================== */

export type BlocoMercado = {
  mercado_principal: string | null;
  selecao: string | null;
  odd: number | null;
  casa: string | null;
  odd_fechamento: number | null;
  movimento: string | null;
  outras_casas: string | null;
  observacao: string | null;
};

export type BlocoTime = {
  xg_for_10: number | null;
  xg_against_10: number | null;
  forma: string | null;
  descanso_dias: number | null;
  desfalques: string[];
  leitura: string | null;
};

export type BlocoTimes = {
  casa: BlocoTime;
  fora: BlocoTime;
  confronto_direto: string | null;
  leitura: string | null;
};

export type BlocoModelo = {
  prob_casa: number | null;
  prob_empate: number | null;
  prob_fora: number | null;
  lambda_casa: number | null;
  lambda_fora: number | null;
  gols_esperados: number | null;
  cartoes_esperados: number | null;
  placar_mais_provavel: string | null;
  confianca_modelo: number | null;
  alertas: string[];
};

export type BlocoEdge = {
  existe: boolean;
  ev_pct: number | null;
  prob_modelo: number | null;
  prob_implicita: number | null;
  kelly_pct: number | null;
  fonte: string | null;
  observacao: string | null;
};

export type BlocoConfianca = {
  score: number;
  justificativa: string | null;
  lacunas: string[];
};

export type BlocoVeredito = {
  acao: "aposta" | "sem_aposta";
  mercado: string | null;
  selecao: string | null;
  odd_minima: number | null;
  stake_pct: number | null;
  resumo: string | null;
};

export type QuantAnalysis = {
  mercado: BlocoMercado;
  times: BlocoTimes;
  modelo: BlocoModelo;
  edge: BlocoEdge;
  confianca: BlocoConfianca;
  veredito: BlocoVeredito;
};

/** Rótulo humano de cada bloco, na ordem de leitura da UI. */
export const BLOCOS_QUANT = [
  { id: "mercado", rotulo: "Mercado" },
  { id: "times", rotulo: "Times" },
  { id: "modelo", rotulo: "Modelo" },
  { id: "edge", rotulo: "Edge" },
  { id: "confianca", rotulo: "Confiança" },
  { id: "veredito", rotulo: "Veredito" },
] as const;

/* ===================== normalização do JSON do quant ===================== */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const obj = (v: unknown): Record<string, unknown> => (isObj(v) ? v : {});

/** Número finito ou null — "1,85", "48%" e "" não viram número por acidente. */
export function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const limpo = v.trim().replace("%", "").replace(",", ".");
  if (!limpo) return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

export function texto(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t.length ? t : null;
}

export function lista(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => texto(x)).filter((x): x is string => !!x);
}

const time = (v: unknown): BlocoTime => {
  const o = obj(v);
  return {
    xg_for_10: num(o.xg_for_10),
    xg_against_10: num(o.xg_against_10),
    forma: texto(o.forma),
    descanso_dias: num(o.descanso_dias),
    desfalques: lista(o.desfalques),
    leitura: texto(o.leitura),
  };
};

/**
 * Lê o JSON do quant sem confiar nele. Devolve sempre os seis blocos — bloco
 * ausente fica vazio (e a UI mostra "bloco não informado"), nunca um número
 * inventado.
 *
 * A única decisão que o código TOMA do modelo é o freio de mão: com
 * `confianca.score` abaixo de `CONFIANCA_MINIMA`, `veredito.acao` vira
 * "sem_aposta" e o motivo entra na justificativa.
 */
export function normalizarQuant(bruto: unknown): QuantAnalysis {
  const r = obj(bruto);
  const mercado = obj(r.mercado);
  const times = obj(r.times);
  const modelo = obj(r.modelo);
  const edge = obj(r.edge);
  const confianca = obj(r.confianca);
  const veredito = obj(r.veredito);

  const score = Math.max(0, Math.min(100, Math.round(num(confianca.score) ?? 0)));
  const acaoBruta = texto(veredito.acao)?.toLowerCase() ?? "";
  const pediuAposta = acaoBruta === "aposta" || acaoBruta === "bet" || acaoBruta === "apostar";
  const liberado = score >= CONFIANCA_MINIMA;
  const acao: BlocoVeredito["acao"] = pediuAposta && liberado ? "aposta" : "sem_aposta";

  const justificativa = texto(confianca.justificativa);
  const freioAplicado = pediuAposta && !liberado;

  return {
    mercado: {
      mercado_principal: texto(mercado.mercado_principal),
      selecao: texto(mercado.selecao),
      odd: num(mercado.odd),
      casa: texto(mercado.casa),
      odd_fechamento: num(mercado.odd_fechamento),
      movimento: texto(mercado.movimento),
      outras_casas: texto(mercado.outras_casas),
      observacao: texto(mercado.observacao),
    },
    times: {
      casa: time(times.casa),
      fora: time(times.fora),
      confronto_direto: texto(times.confronto_direto),
      leitura: texto(times.leitura),
    },
    modelo: {
      prob_casa: num(modelo.prob_casa),
      prob_empate: num(modelo.prob_empate),
      prob_fora: num(modelo.prob_fora),
      lambda_casa: num(modelo.lambda_casa),
      lambda_fora: num(modelo.lambda_fora),
      gols_esperados: num(modelo.gols_esperados),
      cartoes_esperados: num(modelo.cartoes_esperados),
      placar_mais_provavel: texto(modelo.placar_mais_provavel),
      confianca_modelo: num(modelo.confianca_modelo),
      alertas: lista(modelo.alertas),
    },
    edge: {
      existe: edge.existe === true,
      ev_pct: num(edge.ev_pct),
      prob_modelo: num(edge.prob_modelo),
      prob_implicita: num(edge.prob_implicita),
      kelly_pct: num(edge.kelly_pct),
      fonte: texto(edge.fonte),
      observacao: texto(edge.observacao),
    },
    confianca: {
      score,
      justificativa: freioAplicado
        ? [justificativa, `Confiança ${score} abaixo do piso de ${CONFIANCA_MINIMA}: veredito rebaixado para sem aposta.`]
            .filter(Boolean)
            .join(" ")
        : justificativa,
      lacunas: lista(confianca.lacunas),
    },
    veredito: {
      acao,
      mercado: texto(veredito.mercado),
      selecao: texto(veredito.selecao),
      odd_minima: num(veredito.odd_minima),
      stake_pct: acao === "aposta" ? num(veredito.stake_pct) : null,
      resumo: texto(veredito.resumo),
    },
  };
}

/** `true` quando o JSON do quant tem pelo menos um bloco com conteúdo real. */
export function quantTemConteudo(q: QuantAnalysis): boolean {
  return Boolean(
    q.mercado.mercado_principal ||
      q.modelo.prob_casa != null ||
      q.times.leitura ||
      q.veredito.resumo ||
      q.edge.fonte,
  );
}

/* ===================== texto do editor (camada 2) ===================== */

export type TextoEditor = {
  titulo: string | null;
  lead: string | null;
  contexto: string | null;
  leitura: string | null;
  recomendacao: string | null;
  risco: string | null;
  /** Texto integral como veio do editor (auditoria e botão "ver bruto"). */
  bruto: string;
  /** Palavras contadas no bruto — a UI mostra para o revisor conferir o alvo. */
  palavras: number;
};

type ChaveEditor = keyof Omit<TextoEditor, "bruto" | "palavras">;

/**
 * Marcador → chave, comparado no INÍCIO da linha e sem acento (`normaliza`),
 * porque o modelo alterna "TÍTULO", "TITULO", "[TÍTULO]" e "Título:".
 *
 * Ancorar no começo da linha não é preciosismo: a palavra "leitura" aparece no
 * corpo do texto ("a leitura é de jogo aberto") e um marcador procurado em
 * qualquer posição partiria a peça no meio da frase.
 */
const MARCAS: Array<{ inicio: RegExp; chave: ChaveEditor }> = [
  { inicio: /^TITULO/, chave: "titulo" },
  { inicio: /^LEAD/, chave: "lead" },
  { inicio: /^CONTEXTO/, chave: "contexto" },
  { inicio: /^LEITURA/, chave: "leitura" },
  { inicio: /^RECOMENDACAO/, chave: "recomendacao" },
  { inicio: /^O QUE PODE DAR ERRADO/, chave: "risco" },
];

/** Sem acento e em caixa alta — o formato em que `MARCAS` é comparado. */
const normaliza = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

/**
 * Marcador no começo da linha (com ou sem colchete), já com o resto do texto
 * que estava na mesma linha. `null` = linha de corpo.
 */
function marcadorDaLinha(linha: string): { chave: ChaveEditor; resto: string } | null {
  const semColchete = linha.replace(/^\s*\[\s*/, "");
  const plano = normaliza(semColchete);
  for (const m of MARCAS) {
    const casou = m.inicio.exec(plano);
    if (!casou) continue;
    const resto = semColchete
      .slice(casou[0].length)
      .replace(/^\s*\]?\s*:?\s*/, "")
      .trim();
    return { chave: m.chave, resto };
  }
  return null;
}

/**
 * Quebra o texto do editor nos seis marcadores. Tolerante de propósito:
 * marcador com/sem acento, com/sem colchete, em caixa diferente — o texto é
 * lido do mesmo jeito. Sem marcador nenhum, o bruto vira `lead` (nunca
 * perdemos o que o modelo escreveu).
 */
export function lerTextoEditor(textoBruto: string): TextoEditor {
  const bruto = (textoBruto ?? "").trim();
  const vazio: TextoEditor = {
    titulo: null,
    lead: null,
    contexto: null,
    leitura: null,
    recomendacao: null,
    risco: null,
    bruto,
    palavras: bruto ? bruto.split(/\s+/).filter(Boolean).length : 0,
  };
  if (!bruto) return vazio;

  /* Linha a linha, e não por regex global: marcador só vale no começo da linha,
     então a palavra "leitura" dentro de uma frase continua sendo frase. */
  const saida: TextoEditor = { ...vazio };
  const corpos = new Map<ChaveEditor, string[]>();
  let atual: ChaveEditor | null = null;
  let achouMarcador = false;

  for (const linha of bruto.split(/\r?\n/)) {
    const marca = marcadorDaLinha(linha);
    if (marca) {
      achouMarcador = true;
      atual = marca.chave;
      if (!corpos.has(atual)) corpos.set(atual, []);
      if (marca.resto) corpos.get(atual)!.push(marca.resto);
      continue;
    }
    if (atual && linha.trim()) corpos.get(atual)!.push(linha.trim());
  }

  if (!achouMarcador) return { ...vazio, lead: bruto };

  for (const [chave, partes] of corpos) {
    const corpo = partes.join("\n").trim();
    if (corpo) saida[chave] = corpo;
  }
  return saida;
}
