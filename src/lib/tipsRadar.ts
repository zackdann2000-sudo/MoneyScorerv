/**
 * TIPS RADAR — catálogo de mercados e probabilidade por frequência/motor.
 *
 * Módulo PURO (sem rede, sem banco, sem Next): recebe o histórico recente dos
 * dois times (o mesmo `HistGame[]` da ESPN que o resto do app usa) e devolve,
 * para cada mercado pedido, a probabilidade do MODELO sobre dados REAIS.
 *
 * REGRA DE OURO (dados): nunca inventar número. Cada mercado declara, no
 * catálogo, se existe base histórica para ele:
 *   • `disponivel: false` → a fonte NÃO publica a métrica em lugar nenhum.
 *     A UI mostra "Indisponível" e o mercado nem é calculado.
 *   • `ht: true` → mercado de 1º tempo cujo valor sai do cache `match_halves_cache`
 *     (Bzzoiro, pré-computado por cron). Se o cache não cobriu o jogo/time, o
 *     resultado é `semDados` com `AVISO_1T` — a UI mostra o aviso, nunca um número.
 *   • amostra vazia em um jogo específico → `semDados: true` no resultado.
 *     A UI mostra "sem base para este jogo" em vez de uma probabilidade falsa.
 *
 * Modelos usados:
 *   • mercados de TIME/JOGO  → frequência histórica (acertos / jogos com dado).
 *   • mercados de VITÓRIA     → Poisson 1X2 (λ do mandante e do visitante).
 */

/* ----------------------------- tipos ----------------------------- */

/** Métricas de 1º tempo de UM jogo, do ponto de vista do time analisado. */
export type PrimeiroTempoJogo = {
  corners: number | null;
  oppCorners: number | null;
  cards: number | null;
  oppCards: number | null;
  shots: number | null;
  oppShots: number | null;
  sot: number | null;
  oppSot: number | null;
  offsides: number | null;
  oppOffsides: number | null;
};

/** Forma crua do 1º tempo no cache (`match_halves_cache.first_half`). */
export type Halves1TBruto = {
  home: {
    corners?: number | null;
    cards?: number | null;
    shots?: number | null;
    sot?: number | null;
    offsides?: number | null;
  };
  away: {
    corners?: number | null;
    cards?: number | null;
    shots?: number | null;
    sot?: number | null;
    offsides?: number | null;
  };
};

/** Subconjunto mínimo de um jogo do histórico (HistGame é superconjunto). */
export type JogoRadar = {
  gf: number;
  ga: number;
  home?: boolean;
  htGf?: number | null;
  htGa?: number | null;
  corners?: number | null;
  oppCorners?: number | null;
  yellow?: number | null;
  red?: number | null;
  oppYellow?: number | null;
  oppRed?: number | null;
  offsides?: number | null;
  oppOffsides?: number | null;
  shots?: number | null;
  oppShots?: number | null;
  sot?: number | null;
  oppSot?: number | null;
  saves?: number | null;
  oppSaves?: number | null;
  /** Estatísticas do 1º tempo (cache Bzzoiro). Ausente = jogo não sincronizado. */
  ht?: PrimeiroTempoJogo | null;
};

/** De onde sai o número do mercado. */
export type EscopoMercado = "time" | "jogo" | "modelo";

/** Time avaliado quando o mercado é de lado único. */
export type LadoMercado = "casa" | "fora";

export type MercadoTips = {
  id: string;
  /** Grupo exibido no seletor da UI. */
  categoria: string;
  rotulo: string;
  detalhe: string;
  escopo: EscopoMercado;
  /** Presente em escopo "time" e "modelo" (qual time o filtro avalia). */
  lado?: LadoMercado;
  /** Não usar quando `escopo === "modelo"`. */
  linha: number | null;
  /** `false` = sem base histórica na fonte → UI mostra "Indisponível". */
  disponivel: boolean;
  /** Motivo da indisponibilidade (só quando `disponivel === false`). */
  motivo?: string;
  /** Mercado de 1º tempo: o valor sai de `JogoRadar.ht`, não da partida inteira. */
  ht?: boolean;
  /** Como extrair o valor de um jogo (escopo "time" ou "jogo"). */
  valor?: (g: JogoRadar) => number | null;
};

export type ResultadoMercado = {
  prob: number | null;
  acertos: number;
  /** Jogos com o dado coletado (pode ser < janela). */
  amostra: number;
  media: number | null;
  /** Série cronológica (mais antigo → mais recente) de acertos. */
  serie: boolean[];
  semDados: boolean;
  /** Texto curto explicando a base do número. */
  base: string;
};

/** Piso mínimo de jogos para publicar uma probabilidade. */
export const MIN_AMOSTRA = 3;

/* ------------------------- helpers numéricos ------------------------- */

const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const soma = (a: number | null, b: number | null): number | null =>
  a == null && b == null ? null : (a ?? 0) + (b ?? 0);

const cartoesTime = (g: JogoRadar): number | null =>
  g.yellow == null && g.red == null ? null : (g.yellow ?? 0) + (g.red ?? 0);

const gols1T = (g: JogoRadar): number | null =>
  g.htGf == null || g.htGa == null ? null : g.htGf + g.htGa;

/** Total de um par de métricas de 1º tempo do jogo; null se o jogo não tem cache. */
const total1T = (g: JogoRadar, a: keyof PrimeiroTempoJogo, b: keyof PrimeiroTempoJogo): number | null =>
  g.ht ? soma(g.ht[a], g.ht[b]) : null;

/**
 * Converte o 1º tempo do cache (`{home, away}`) no ponto de vista do time.
 * `jogoEhCasa` = o time analisado era o mandante NAQUELE jogo (HistGame.home).
 * Devolve `null` quando não há nenhuma métrica — nunca preenche com zero.
 */
export function montarHt(
  bruto: Halves1TBruto | null | undefined,
  jogoEhCasa: boolean,
): PrimeiroTempoJogo | null {
  if (!bruto) return null;
  const proprio = (jogoEhCasa ? bruto.home : bruto.away) ?? {};
  const oponente = (jogoEhCasa ? bruto.away : bruto.home) ?? {};
  const n = (v: unknown): number | null => {
    if (v == null) return null;
    const x = Number(v);
    return Number.isFinite(x) ? x : null;
  };
  const ht: PrimeiroTempoJogo = {
    corners: n(proprio.corners),
    oppCorners: n(oponente.corners),
    cards: n(proprio.cards),
    oppCards: n(oponente.cards),
    shots: n(proprio.shots),
    oppShots: n(oponente.shots),
    sot: n(proprio.sot),
    oppSot: n(oponente.sot),
    offsides: n(proprio.offsides),
    oppOffsides: n(oponente.offsides),
  };
  return Object.values(ht).some((v) => v != null) ? ht : null;
}

/* --------------------------- catálogo --------------------------- */

/**
 * Aviso dos mercados de 1º tempo quando o cache (cron Bzzoiro) ainda não
 * cobriu o jogo/time. Nunca vira número: o resultado sai `semDados`.
 */
export const AVISO_1T =
  "Base de 1º tempo não aquecida para este time — o cache do cron ainda não cobriu estes jogos.";
/**
 * Mercados do radar que têm cotação na Pinnacle (a única âncora de odd).
 * Sem cotação da Pinnacle não há EV — regra inegociável do produto.
 */
export const ANCORA_MERCADO: Record<string, { market: string; selection: string }> = {
  over15_jogo: { market: "Over/Under", selection: "Over 1.5" },
  over25_jogo: { market: "Over/Under", selection: "Over 2.5" },
  win_casa: { market: "1X2", selection: "Home" },
  win_fora: { market: "1X2", selection: "Away" },
};

/** EV em %: (prob × odd) − 1. `null` quando falta prob ou odd válida. */
export function evPct(prob: number | null, odd: number | null | undefined): number | null {
  if (prob == null || odd == null || !Number.isFinite(odd) || odd <= 1) return null;
  if (!(prob > 0) || prob >= 1) return null;
  return +((prob * odd - 1) * 100).toFixed(1);
}

/**
 * Nota geral de fonte exibida no rodapé da tela: deixa claro que a base é o
 * boxscore da ESPN e que jogo sem o dado aparece como "sem base", nunca com
 * um número inventado.
 */
export const NOTA_FONTE_ESPN =
  "Base: boxscore da ESPN (últimos jogos de cada time). Jogo sem o dado aparece como \"sem base\" — o radar não inventa probabilidade.";

/**
 * Lista completa de mercados, na ordem de exibição. É a fonte única da verdade
 * para a rota e para a UI — nenhum mercado pode existir só de um lado.
 */
export const MERCADOS_TIPS: MercadoTips[] = [
  /* --------------------------- Gols --------------------------- */
  { id: "over15_jogo", categoria: "Gols", rotulo: "Over 1.5", detalhe: "Total de gols do jogo", escopo: "jogo", linha: 1.5, disponivel: true, valor: (g) => g.gf + g.ga },
  { id: "over25_jogo", categoria: "Gols", rotulo: "Over 2.5", detalhe: "Total de gols do jogo", escopo: "jogo", linha: 2.5, disponivel: true, valor: (g) => g.gf + g.ga },

  /* ----------------------- Gols 1º Tempo ---------------------- */
  { id: "ht_over05_jogo", categoria: "Gols 1º Tempo", rotulo: "Over 0.5", detalhe: "Total de gols no 1º tempo", escopo: "jogo", linha: 0.5, disponivel: true, valor: gols1T },
  { id: "ht_over15_jogo", categoria: "Gols 1º Tempo", rotulo: "Over 1.5", detalhe: "Total de gols no 1º tempo", escopo: "jogo", linha: 1.5, disponivel: true, valor: gols1T },
  { id: "ht_btts_jogo", categoria: "Gols 1º Tempo", rotulo: "BTTS 1º Tempo", detalhe: "Ambas marcam no 1º tempo", escopo: "jogo", linha: 0.5, disponivel: true, valor: (g) => (g.htGf == null || g.htGa == null ? null : g.htGf > 0 && g.htGa > 0 ? 1 : 0) },

  /* --------------------- Cartões 1º Tempo --------------------- */
  { id: "ht_cards_over05_jogo", categoria: "Cartões 1º Tempo", rotulo: "Over 0.5", detalhe: "Total de cartões no 1º tempo", escopo: "jogo", linha: 0.5, disponivel: true, ht: true, valor: (g) => total1T(g, "cards", "oppCards") },
  { id: "ht_cards_over15_casa", categoria: "Cartões 1º Tempo", rotulo: "Over 1.5 (Casa)", detalhe: "Cartões do mandante no 1º tempo", escopo: "time", lado: "casa", linha: 1.5, disponivel: true, ht: true, valor: (g) => g.ht?.cards ?? null },
  { id: "ht_cards_over15_fora", categoria: "Cartões 1º Tempo", rotulo: "Over 1.5 (Fora)", detalhe: "Cartões do visitante no 1º tempo", escopo: "time", lado: "fora", linha: 1.5, disponivel: true, ht: true, valor: (g) => g.ht?.cards ?? null },

  /* --------------------- Cartões Jogo Todo -------------------- */
  { id: "cards_over15_casa", categoria: "Cartões Jogo Todo", rotulo: "Over 1.5 (Casa)", detalhe: "Cartões do mandante no jogo", escopo: "time", lado: "casa", linha: 1.5, disponivel: true, valor: cartoesTime },
  { id: "cards_over15_fora", categoria: "Cartões Jogo Todo", rotulo: "Over 1.5 (Fora)", detalhe: "Cartões do visitante no jogo", escopo: "time", lado: "fora", linha: 1.5, disponivel: true, valor: cartoesTime },

  /* ------------------------ Impedimentos ---------------------- */
  { id: "offsides_over15_casa", categoria: "Impedimentos", rotulo: "Over 1.5 (Casa)", detalhe: "Impedimentos do mandante", escopo: "time", lado: "casa", linha: 1.5, disponivel: true, valor: (g) => num(g.offsides) },
  { id: "offsides_over15_fora", categoria: "Impedimentos", rotulo: "Over 1.5 (Fora)", detalhe: "Impedimentos do visitante", escopo: "time", lado: "fora", linha: 1.5, disponivel: true, valor: (g) => num(g.offsides) },
  { id: "ht_offsides_over05_jogo", categoria: "Impedimentos", rotulo: "Over 0.5 (1º T)", detalhe: "Impedimentos no 1º tempo", escopo: "jogo", linha: 0.5, disponivel: true, ht: true, valor: (g) => total1T(g, "offsides", "oppOffsides") },
  { id: "ht_offsides_over15_jogo", categoria: "Impedimentos", rotulo: "Over 1.5 (1º T)", detalhe: "Impedimentos no 1º tempo", escopo: "jogo", linha: 1.5, disponivel: true, ht: true, valor: (g) => total1T(g, "offsides", "oppOffsides") },

  /* ------------------------- Escanteios ----------------------- */
  { id: "corners_over95_jogo", categoria: "Escanteios", rotulo: "Over 9.5", detalhe: "Total de escanteios do jogo", escopo: "jogo", linha: 9.5, disponivel: true, valor: (g) => soma(num(g.corners), num(g.oppCorners)) },

  /* --------------------- Escanteios 1º Tempo ------------------ */
  { id: "ht_corners_over35_casa", categoria: "Escanteios 1º Tempo", rotulo: "Over 3.5 (Casa)", detalhe: "Escanteios do mandante no 1º tempo", escopo: "time", lado: "casa", linha: 3.5, disponivel: true, ht: true, valor: (g) => g.ht?.corners ?? null },
  { id: "ht_corners_over35_fora", categoria: "Escanteios 1º Tempo", rotulo: "Over 3.5 (Fora)", detalhe: "Escanteios do visitante no 1º tempo", escopo: "time", lado: "fora", linha: 3.5, disponivel: true, ht: true, valor: (g) => g.ht?.corners ?? null },
  { id: "ht_corners_over35_jogo", categoria: "Escanteios 1º Tempo", rotulo: "Over 3.5 (Jogo)", detalhe: "Escanteios do 1º tempo", escopo: "jogo", linha: 3.5, disponivel: true, ht: true, valor: (g) => total1T(g, "corners", "oppCorners") },
  { id: "ht_corners_over45_casa", categoria: "Escanteios 1º Tempo", rotulo: "Over 4.5 (Casa)", detalhe: "Escanteios do mandante no 1º tempo", escopo: "time", lado: "casa", linha: 4.5, disponivel: true, ht: true, valor: (g) => g.ht?.corners ?? null },
  { id: "ht_corners_over45_fora", categoria: "Escanteios 1º Tempo", rotulo: "Over 4.5 (Fora)", detalhe: "Escanteios do visitante no 1º tempo", escopo: "time", lado: "fora", linha: 4.5, disponivel: true, ht: true, valor: (g) => g.ht?.corners ?? null },
  { id: "ht_corners_over45_jogo", categoria: "Escanteios 1º Tempo", rotulo: "Over 4.5 (Jogo)", detalhe: "Escanteios do 1º tempo", escopo: "jogo", linha: 4.5, disponivel: true, ht: true, valor: (g) => total1T(g, "corners", "oppCorners") },
  { id: "ht_corners_over55_jogo", categoria: "Escanteios 1º Tempo", rotulo: "Over 5.5 (Jogo)", detalhe: "Escanteios do 1º tempo", escopo: "jogo", linha: 5.5, disponivel: true, ht: true, valor: (g) => total1T(g, "corners", "oppCorners") },

  /* -------------------- Melhor time a vencer ------------------ */
  { id: "win_casa", categoria: "Melhor Time para Vencer", rotulo: "Vitória da Casa", detalhe: "Probabilidade de vitória do mandante", escopo: "modelo", lado: "casa", linha: null, disponivel: true },
  { id: "win_fora", categoria: "Melhor Time para Vencer", rotulo: "Vitória do Visitante", detalhe: "Probabilidade de vitória do visitante", escopo: "modelo", lado: "fora", linha: null, disponivel: true },

  /* ------------------------ Finalizações ---------------------- */
  { id: "shots_over105_casa", categoria: "Finalizações", rotulo: "10.5+ (Casa)", detalhe: "Finalizações do mandante", escopo: "time", lado: "casa", linha: 10.5, disponivel: true, valor: (g) => num(g.shots) },
  { id: "shots_over105_fora", categoria: "Finalizações", rotulo: "10.5+ (Visitante)", detalhe: "Finalizações do visitante", escopo: "time", lado: "fora", linha: 10.5, disponivel: true, valor: (g) => num(g.shots) },
  { id: "shots_over255_jogo", categoria: "Finalizações", rotulo: "25.5+ (Jogo Todo)", detalhe: "Total de finalizações do jogo", escopo: "jogo", linha: 25.5, disponivel: true, valor: (g) => soma(num(g.shots), num(g.oppShots)) },
  { id: "ht_shots_over45_jogo", categoria: "Finalizações", rotulo: "4.5+ (1º T)", detalhe: "Finalizações no 1º tempo", escopo: "jogo", linha: 4.5, disponivel: true, ht: true, valor: (g) => total1T(g, "shots", "oppShots") },
  { id: "ht_shots_over55_jogo", categoria: "Finalizações", rotulo: "5.5+ (1º T)", detalhe: "Finalizações no 1º tempo", escopo: "jogo", linha: 5.5, disponivel: true, ht: true, valor: (g) => total1T(g, "shots", "oppShots") },

  /* ----------------------- Chutes no Gol ---------------------- */
  { id: "sot_over95_casa", categoria: "Chutes no Gol", rotulo: "9.5+ (Casa)", detalhe: "Chutes no gol do mandante", escopo: "time", lado: "casa", linha: 9.5, disponivel: true, valor: (g) => num(g.sot) },
  { id: "sot_over95_fora", categoria: "Chutes no Gol", rotulo: "9.5+ (Visitante)", detalhe: "Chutes no gol do visitante", escopo: "time", lado: "fora", linha: 9.5, disponivel: true, valor: (g) => num(g.sot) },
  { id: "sot_over95_jogo", categoria: "Chutes no Gol", rotulo: "9.5+ (Jogo Todo)", detalhe: "Total de chutes no gol do jogo", escopo: "jogo", linha: 9.5, disponivel: true, valor: (g) => soma(num(g.sot), num(g.oppSot)) },
  { id: "ht_sot_over15_jogo", categoria: "Chutes no Gol", rotulo: "1.5+ (1º T)", detalhe: "Chutes no gol no 1º tempo", escopo: "jogo", linha: 1.5, disponivel: true, ht: true, valor: (g) => total1T(g, "sot", "oppSot") },
  { id: "ht_sot_over25_jogo", categoria: "Chutes no Gol", rotulo: "2.5+ (1º T)", detalhe: "Chutes no gol no 1º tempo", escopo: "jogo", linha: 2.5, disponivel: true, ht: true, valor: (g) => total1T(g, "sot", "oppSot") },

  /* -------------------- Defesas do Goleiro ------------------- */
  { id: "saves_over45_casa", categoria: "Defesas do Goleiro", rotulo: "4.5+ (Casa)", detalhe: "Defesas do goleiro do mandante", escopo: "time", lado: "casa", linha: 4.5, disponivel: true, valor: (g) => num(g.saves) },
  { id: "saves_over45_fora", categoria: "Defesas do Goleiro", rotulo: "4.5+ (Visitante)", detalhe: "Defesas do goleiro do visitante", escopo: "time", lado: "fora", linha: 4.5, disponivel: true, valor: (g) => num(g.saves) },
];

export const categoriasTips = (): string[] =>
  [...new Set(MERCADOS_TIPS.map((m) => m.categoria))];

export const mercadoPorId = (id: string): MercadoTips | null =>
  MERCADOS_TIPS.find((m) => m.id === id) ?? null;

/* ----------------------- Poissons do 1X2 ----------------------- */

const poisson = (k: number, l: number): number => {
  if (!(l > 0)) return k === 0 ? 1 : 0;
  let fato = 1;
  for (let i = 2; i <= k; i++) fato *= i;
  return (Math.pow(l, k) * Math.exp(-l)) / fato;
};

const GRADE_MAX = 8;

/** P(mandante vence), P(empate), P(visitante vence) a partir dos λ. */
export function prob1x2Radar(lambdaCasa: number, lambdaFora: number): { casa: number; empate: number; fora: number } {
  const pc: number[] = [];
  const pf: number[] = [];
  for (let k = 0; k <= GRADE_MAX; k++) {
    pc.push(poisson(k, lambdaCasa));
    pf.push(poisson(k, lambdaFora));
  }
  let casa = 0;
  let empate = 0;
  let fora = 0;
  for (let i = 0; i <= GRADE_MAX; i++) {
    for (let j = 0; j <= GRADE_MAX; j++) {
      const p = pc[i] * pf[j];
      if (i > j) casa += p;
      else if (i === j) empate += p;
      else fora += p;
    }
  }
  const total = casa + empate + fora || 1;
  return { casa: casa / total, empate: empate / total, fora: fora / total };
}

/* --------------------------- avaliação --------------------------- */

const mediaSimples = (vals: (number | null)[]): number | null => {
  const v = vals.filter((x): x is number => x != null && Number.isFinite(x));
  if (!v.length) return null;
  return +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(2);
};

/** Série de valores de uma lista de jogos (na ordem recebida). */
const serieValores = (jogos: JogoRadar[], valor: (g: JogoRadar) => number | null): number[] =>
  jogos.map(valor).filter((v): v is number => v != null && Number.isFinite(v));

const vazio = (base: string): ResultadoMercado => ({
  prob: null, acertos: 0, amostra: 0, media: null, serie: [], semDados: true, base,
});

/**
 * Probabilidade de frequência: quanto do histórico bateu a linha.
 * Devolve `semDados` (sem inventar) quando não há jogos suficientes.
 */
function frequencia(valores: number[], linha: number, base: string, aviso?: string): ResultadoMercado {
  if (valores.length < MIN_AMOSTRA) return vazio(aviso ?? base);
  const acertos = valores.filter((v) => v > linha).length;
  return {
    prob: acertos / valores.length,
    acertos,
    amostra: valores.length,
    media: mediaSimples(valores),
    serie: valores.map((v) => v > linha),
    semDados: false,
    base,
  };
}

function lambdaDe(jogos: JogoRadar[], pick: (g: JogoRadar) => number | null, casa: boolean): number | null {
  /* Prefere o recorte do lado (jogos em casa/fora); cai para o histórico
     inteiro quando sobra pouca amostra daquele lado. */
  const doLado = jogos.filter((g) => (g.home === true) === casa);
  const fonte = doLado.length >= MIN_AMOSTRA ? doLado : jogos;
  return mediaSimples(fonte.map(pick));
}

/**
 * Avalia um mercado para um confronto.
 *
 * @param mercado  item do catálogo
 * @param casa     histórico do mandante (mais recente primeiro)
 * @param fora     histórico do visitante (mais recente primeiro)
 */
export function avaliarMercado(
  mercado: MercadoTips,
  casa: JogoRadar[],
  fora: JogoRadar[],
): ResultadoMercado {
  if (!mercado.disponivel) return vazio(mercado.motivo ?? "Sem base histórica.");

  if (mercado.escopo === "modelo") {
    const lambdaCasa = lambdaDe(casa, (g) => g.gf, true);
    const lambdaFora = lambdaDe(fora, (g) => g.gf, false);
    const defCasa = lambdaDe(casa, (g) => g.ga, true);
    const defFora = lambdaDe(fora, (g) => g.ga, false);
    const lc = lambdaCasa != null && defFora != null ? (lambdaCasa + defFora) / 2 : null;
    const lf = lambdaFora != null && defCasa != null ? (lambdaFora + defCasa) / 2 : null;
    const base = `λ casa ${lc?.toFixed(2) ?? "—"} · λ fora ${lf?.toFixed(2) ?? "—"}`;
    if (lc == null || lf == null) return vazio(base);
    const p = prob1x2Radar(lc, lf);
    const prob = mercado.lado === "fora" ? p.fora : p.casa;
    return { prob, acertos: 0, amostra: Math.min(casa.length, fora.length), media: null, serie: [], semDados: false, base };
  }

  const valor = mercado.valor;
  if (!valor) return vazio("Mercado sem extrator de valor.");
  const linha = mercado.linha ?? 0.5;

  if (mercado.escopo === "time") {
    const jogos = mercado.lado === "fora" ? fora : casa;
    const doLado = jogos.filter((g) => (g.home === true) === (mercado.lado === "casa"));
    const fonte = doLado.length >= MIN_AMOSTRA ? doLado : jogos;
    const valores = serieValores(fonte, valor);
    return frequencia(
      valores,
      linha,
      `${mercado.detalhe} · ${mercado.lado === "fora" ? "visitante" : "mandante"} nos últimos ${valores.length || 0} jogos`,
      mercado.ht ? AVISO_1T : undefined,
    );
  }

  /* escopo "jogo": cada histórico de time é uma observação do total do jogo. */
  const valores = [...serieValores(casa, valor), ...serieValores(fora, valor)];
  return frequencia(
    valores,
    linha,
    `total do jogo nos últimos ${valores.length || 0} jogos dos dois times`,
    mercado.ht ? AVISO_1T : undefined,
  );
}
