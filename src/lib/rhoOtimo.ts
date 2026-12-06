/**
 * ρ (rho) ótimo do Dixon-Coles — estimado por Brier, com recuo para a literatura.
 *
 * ## O que o ρ faz
 *
 * O Poisson puro subestima placares baixos e empates: 0-0, 1-0, 0-1 e 1-1 saem
 * "finos" demais. Dixon & Coles (1997) corrigem essa dependência entre os gols
 * dos dois times com um fator τ aplicado só a essas quatro células:
 *
 *     τ(x,y) = 1 − λh·λa·ρ      (x=y=0)
 *     τ(x,y) = 1 + λh·ρ          (x=0,y=1)
 *     τ(x,y) = 1 + λa·ρ          (x=1,y=0)
 *     τ(x,y) = 1 − ρ             (x=y=1)
 *
 * ρ > 0 infla 1-0/0-1 e esvazia 0-0/1-1; ρ < 0 faz o contrário. O sinal importa
 * mais que o módulo — e é o sinal que a literatura de futebol (ρ ≈ −0,06) e o
 * nosso motor já usam.
 *
 * ## Por que estimar por Brier e não por likelihood
 *
 * A pergunta de produto não é "qual ρ explica melhor a contagem de gols", é
 * "qual ρ faz o motor acertar mais o 1X2 que ele publica". Brier é a métrica do
 * produto: penaliza confiança errada, é a mesma régua do `rho:brier` e cabe no
 * mesmo ledger. Log-loss também é calculada, como segunda opinião.
 *
 * ## Honestidade estatística (a parte que não pode faltar)
 *
 * - Ganho de Brier de 0,0005 em 300 observações é ruído, não vitória: abaixo de
 *   `MIN_OBS_CONFIAVEL` (200) o resultado é **não confiável** e o motor mantém
 *   `RHO_LITERATURA`.
 * - O script `scripts/rho-otimo.ts` é quem lê o banco. Este módulo é puro: entra
 *   lista de (λh, λa, resultado), sai ρ. Nada aqui inventa observação.
 */

import { dcTau, GRADE_MAX, RHO } from "./model";

/** Limites da varredura. Fora disso o τ pode ficar negativo em λ altos. */
export const RHO_MIN = -0.2;
export const RHO_MAX = 0.2;
/** Passo da varredura (grade de 41 pontos). */
export const RHO_PASSO = 0.01;
/** Valor da literatura para futebol, usado enquanto não há dado suficiente. */
export const RHO_LITERATURA = -0.06;
/** Observações mínimas para confiar no ρ estimado (IC e ruído). */
export const MIN_OBS_CONFIAVEL = 200;
/**
 * Piso de ruído do ganho de Brier. Quem decide de fato é o intervalo de
 * confiança pareado (`diferencaPareada`): o efeito do ρ no Brier é pequeno por
 * natureza — ele age em UMA das três colunas (empate) — então um limiar
 * absoluto alto nunca dispararia e um baixo aceitaria ruído. Com n grande o IC
 * estreita e o ganho real aparece; com n pequeno, não.
 */
export const GANHO_MINIMO = 1e-6;

/** Z do intervalo de confiança de 95% (unilateral). */
export const Z_95 = 1.96;

export type Resultado1x2 = "home" | "draw" | "away";

export type ObservacaoRho = {
  /** λ do mandante que o motor publicou no momento do pick. */
  lambdaHome: number;
  /** λ do visitante no mesmo instante. */
  lambdaAway: number;
  /** O que aconteceu de fato. */
  resultado: Resultado1x2;
};

export type Probs1x2 = { home: number; draw: number; away: number };

export type ResultadoRho = {
  /** ρ escolhido (o da varredura, ou o da literatura quando não confiável). */
  rho: number;
  /** Brier do ρ escolhido. */
  brier: number;
  /** Brier do ρ da literatura, para comparar. */
  brierLiteratura: number;
  /** `brierLiteratura - brier` (>0 = o ρ escolhido é melhor). */
  ganho: number;
  /** Brier do ρ = 0 (Poisson puro), como régua de baixo. */
  brierZero: number;
  logLoss: number;
  observacoes: number;
  /**
   * `false` quando n < MIN_OBS_CONFIAVEL ou o ganho não passa no IC 95%
   * pareado. `true` significa: dá para trocar o ρ do motor por este.
   */
  confiavel: boolean;
  /** Texto pronto para log/relatório. */
  motivo: string;
  /** Todos os pontos avaliados (para o gráfico do relatório). */
  curva: { rho: number; brier: number }[];
};

/**
 * Vetor de Poisson(λ) de 0..GRADE_MAX, com cache por λ.
 *
 * A varredura de ρ monta a MESMA grade centenas de vezes para o mesmo λ (uma
 * por ρ, uma por observação que compartilha o jogo). Sem o cache isso era
 * 2 × 81 potências por observação — caro num celular quando o ledger tem
 * milhares de picks. O cache é por λ, então não muda nenhum resultado.
 */
const CACHE_POISSON = new Map<string, number[]>();
const CACHE_MAX = 512;

function poisVetor(lambda: number): number[] {
  const chave = lambda.toFixed(6);
  const hit = CACHE_POISSON.get(chave);
  if (hit) return hit;
  const out = new Array<number>(GRADE_MAX + 1);
  let f = 1;
  for (let k = 0; k <= GRADE_MAX; k++) {
    if (k > 1) f *= k;
    out[k] = (Math.pow(lambda, k) * Math.exp(-lambda)) / f;
  }
  if (CACHE_POISSON.size >= CACHE_MAX) CACHE_POISSON.clear();
  CACHE_POISSON.set(chave, out);
  return out;
}

/** Grade de placares com τ aplicado, normalizada. */
export function probs1x2(lambdaHome: number, lambdaAway: number, rho: number = RHO): Probs1x2 {
  const lh = Number(lambdaHome), la = Number(lambdaAway);
  if (!Number.isFinite(lh) || !Number.isFinite(la) || lh <= 0 || la <= 0) {
    return { home: 0, draw: 0, away: 0 };
  }
  const MAX = GRADE_MAX;
  const ph2 = poisVetor(lh), pa2 = poisVetor(la);
  let ph = 0, pd = 0, pa = 0, total = 0;
  for (let x = 0; x <= MAX; x++) {
    for (let y = 0; y <= MAX; y++) {
      let p = ph2[x] * pa2[y] * dcTau(x, y, lh, la, rho);
      if (!(p > 0)) p = 0;
      total += p;
      if (x > y) ph += p;
      else if (x === y) pd += p;
      else pa += p;
    }
  }
  if (!(total > 0)) return { home: 0, draw: 0, away: 0 };
  return { home: ph / total, draw: pd / total, away: pa / total };
}

/** Brier de uma observação: Σ (p − y)² sobre as três classes. */
export function brierObservacao(probs: Probs1x2, resultado: Resultado1x2): number {
  const y = { home: 0, draw: 0, away: 0 };
  if (resultado in y) y[resultado] = 1;
  return (
    (probs.home - y.home) ** 2 +
    (probs.draw - y.draw) ** 2 +
    (probs.away - y.away) ** 2
  );
}

/** Brier médio de um ρ sobre todas as observações (menor = melhor). */
export function brierDoRho(observacoes: readonly ObservacaoRho[], rho: number): number {
  if (!observacoes.length) return Number.NaN;
  let soma = 0;
  for (const o of observacoes) soma += brierObservacao(probs1x2(o.lambdaHome, o.lambdaAway, rho), o.resultado);
  return soma / observacoes.length;
}

const LIMITE_LOG = 1e-6;

/** Log-loss médio (multiclasse) de um ρ. */
export function logLossDoRho(observacoes: readonly ObservacaoRho[], rho: number): number {
  if (!observacoes.length) return Number.NaN;
  let soma = 0;
  for (const o of observacoes) {
    const p = probs1x2(o.lambdaHome, o.lambdaAway, rho);
    const prob = Math.min(1 - LIMITE_LOG, Math.max(LIMITE_LOG, p[o.resultado] ?? LIMITE_LOG));
    soma += -Math.log(prob);
  }
  return soma / observacoes.length;
}

/**
 * Diferença de Brier PAREADA por observação (rhoA − rhoB), com erro-padrão.
 *
 * É o mesmo teste do `scripts/rho-brier.ts`: os dois ρ veem os MESMOS jogos, o
 * que importa é a diferença por pick, não a média de dois grupos separados.
 * `significativo` = o ρ candidato tem Brier menor de forma defensável (o
 * limite inferior do IC 95% da diferença fica acima de zero).
 */
export function diferencaPareada(
  observacoes: readonly ObservacaoRho[],
  rhoB: number,
  rhoA: number,
): { media: number; erroPadrao: number; z: number; significativo: boolean; amostra: number } {
  const n = observacoes.length;
  if (!n) return { media: 0, erroPadrao: 0, z: 0, significativo: false, amostra: 0 };
  let soma = 0;
  const difs: number[] = [];
  for (const o of observacoes) {
    const a = brierObservacao(probs1x2(o.lambdaHome, o.lambdaAway, rhoA), o.resultado);
    const b = brierObservacao(probs1x2(o.lambdaHome, o.lambdaAway, rhoB), o.resultado);
    const d = a - b; // > 0 = rhoB melhor
    difs.push(d);
    soma += d;
  }
  const media = soma / n;
  const variancia = n > 1 ? difs.reduce((s, d) => s + (d - media) ** 2, 0) / (n - 1) : 0;
  const erroPadrao = n > 1 ? Math.sqrt(variancia / n) : Number.POSITIVE_INFINITY;
  const z = erroPadrao > 0 ? media / erroPadrao : 0;
  return {
    media: +media.toFixed(6),
    erroPadrao: Number.isFinite(erroPadrao) ? +erroPadrao.toFixed(6) : Number.POSITIVE_INFINITY,
    z: +z.toFixed(3),
    significativo: Number.isFinite(erroPadrao) && media - Z_95 * erroPadrao > 0,
    amostra: n,
  };
}

/** Varredura completa da grade: `[{ rho, brier }]`. */
export function curvaDeRho(
  observacoes: readonly ObservacaoRho[],
  opts: { min?: number; max?: number; passo?: number } = {},
): { rho: number; brier: number }[] {
  const min = opts.min ?? RHO_MIN, max = opts.max ?? RHO_MAX, passo = opts.passo ?? RHO_PASSO;
  const out: { rho: number; brier: number }[] = [];
  for (let rho = min; rho <= max + 1e-9; rho += passo) {
    const r = +rho.toFixed(4);
    out.push({ rho: r, brier: brierDoRho(observacoes, r) });
  }
  return out;
}

/**
 * ρ que minimiza o Brier na amostra recebida — com recuo declarado para a
 * literatura quando a amostra não sustenta a decisão.
 *
 * Nunca "escolhe" um ρ melhor do que o dado mostra: se o ganho sobre a
 * literatura for menor que `GANHO_MINIMO`, devolve a literatura e diz por quê.
 */
export function rhoOtimo(observacoes: readonly ObservacaoRho[], opts: { rhoLiteratura?: number } = {}): ResultadoRho {
  const literatura = opts.rhoLiteratura ?? RHO_LITERATURA;
  const n = observacoes.length;
  const vazio: ResultadoRho = {
    rho: literatura,
    brier: Number.NaN,
    brierLiteratura: Number.NaN,
    ganho: 0,
    brierZero: Number.NaN,
    logLoss: Number.NaN,
    observacoes: n,
    confiavel: false,
    motivo: "Sem observação liquidada: mantido o ρ da literatura.",
    curva: [],
  };
  if (!n) return vazio;

  const curva = curvaDeRho(observacoes);
  let melhor = curva[0];
  for (const ponto of curva) if (ponto.brier < melhor.brier) melhor = ponto;

  const brierLit = brierDoRho(observacoes, literatura);
  const brierZero = brierDoRho(observacoes, 0);
  const ganho = +(brierLit - melhor.brier).toFixed(6);
  const suficiente = n >= MIN_OBS_CONFIAVEL;
  const teste = diferencaPareada(observacoes, melhor.rho, literatura);
  const ganhoReal = ganho >= GANHO_MINIMO && teste.significativo;

  if (!suficiente) {
    return {
      ...vazio,
      brier: +brierDoRho(observacoes, literatura).toFixed(6),
      brierLiteratura: +brierLit.toFixed(6),
      brierZero: +brierZero.toFixed(6),
      logLoss: +logLossDoRho(observacoes, literatura).toFixed(6),
      curva,
      motivo: `Amostra de ${n} < ${MIN_OBS_CONFIAVEL}: ρ estimado (${melhor.rho.toFixed(2)}) não é confiável. Mantido ${literatura.toFixed(2)} da literatura.`,
    };
  }
  if (!ganhoReal) {
    return {
      ...vazio,
      brier: +brierLit.toFixed(6),
      brierLiteratura: +brierLit.toFixed(6),
      brierZero: +brierZero.toFixed(6),
      ganho,
      logLoss: +logLossDoRho(observacoes, literatura).toFixed(6),
      curva,
      motivo: `Empate técnico: o melhor ρ da grade (${melhor.rho.toFixed(2)}) ganha ${ganho.toFixed(5)} de Brier, com IC 95% tocando o zero (média ${teste.media.toFixed(5)} ± ${(Z_95 * teste.erroPadrao).toFixed(5)}, z ${teste.z}). Mantido ${literatura.toFixed(2)}.`,
    };
  }
  return {
    rho: melhor.rho,
    brier: +melhor.brier.toFixed(6),
    brierLiteratura: +brierLit.toFixed(6),
    ganho,
    brierZero: +brierZero.toFixed(6),
    logLoss: +logLossDoRho(observacoes, melhor.rho).toFixed(6),
    observacoes: n,
    confiavel: true,
    motivo: `Amostra de ${n}: ρ = ${melhor.rho.toFixed(2)} (Brier ${melhor.brier.toFixed(5)} vs ${brierLit.toFixed(5)} da literatura, ganho ${ganho.toFixed(5)}, z ${teste.z} — significativo).`,
    curva,
  };
}

/** ρ que o motor usa hoje — o mesmo de `model.ts`, reexportado por clareza. */
export const RHO_EM_USO = RHO;
