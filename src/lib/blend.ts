/**
 * Blending modelo × mercado — quanta fé dar a cada lado, conforme a amostra.
 *
 * ## A ideia em uma frase
 *
 * O mercado não é burro: 30 milhões de dólares de volume agregam informação que
 * 10 jogos de histórico não têm. Mas o mercado também não é o dono da verdade:
 * quando o motor tem 25 jogos de cada lado, ele sabe coisas que o preço não
 * embutiu — e é exatamente aí que existe valor. O blend é uma **regra fixa,
 * declarada e auditável** de quanto confiar em cada um em função de `n`.
 *
 * ## A regra
 *
 * | amostra (n) | modelo | mercado | leitura |
 * |---|---|---|---|
 * | n < 10      | 40%    | 60%     | amostra curta: mercado manda |
 * | 10 ≤ n ≤ 20 | interpolação linear | | transição |
 * | n > 20      | 70%    | 30%     | amostra cheia: modelo manda |
 *
 * Entre 10 e 20 o peso do modelo sobe linearmente de 0,40 a 0,70 — é a mesma
 * ideia de `shrink` do λ: quanto menos dado, mais perto do prior (o mercado é
 * o prior mais informado que existe).
 *
 * ## O que o blend NÃO é
 *
 * Não é uma desculpa para "suavizar" o número e nunca errar: ele reduz o edge
 * de propósito. Com n < 10, um edge de 10 p.p. vira 4 p.p. — e essa é a
 * intenção. Um pick de 10 p.p. em 6 jogos de amostra é, com muito mais
 * frequência, ruído do que informação.
 *
 * ## Contrato
 *
 * - `probMercado` deve ser a probabilidade **justa** (de-vig), nunca `1/odd`
 *   crua — comparar modelo com preço com margem embutida cria edge falso.
 * - Amostra desconhecida (`null`/`NaN`) → blend NÃO se aplica (`aplicado:false`)
 *   e a probabilidade devolvida é a do modelo. Sem amostra não há regra.
 * - Mercado ausente/ inválido → blend NÃO se aplica.
 * - Saída sempre em (0, 1).
 */

/** Amostra a partir da qual o modelo começa a ganhar peso do mercado (10). */
export const AMOSTRA_BAIXA = 10;

/** Amostra a partir da qual o modelo tem o peso máximo (20). */
export const AMOSTRA_ALTA = 20;

/** Peso do modelo na amostra curta (40%) — o resto é mercado. */
export const PESO_MODELO_BAIXO = 0.4;

/** Peso do modelo na amostra cheia (70%) — o resto é mercado. */
export const PESO_MODELO_ALTO = 0.7;

/** Piso/teto da probabilidade final. Nem 0% nem 100% são apostáveis. */
export const PROB_MIN = 0.01;
export const PROB_MAX = 0.99;

export type RotuloBlend = "mercado" | "transicao" | "modelo";

export type PesosBlend = {
  /** 0..1 — fatia do modelo. */
  modelo: number;
  /** 0..1 — fatia do mercado (sempre `1 - modelo`). */
  mercado: number;
  rotulo: RotuloBlend;
  /** Texto curto e honesto para a UI/relatório. */
  motivo: string;
};

const clampProb = (p: number) => Math.min(PROB_MAX, Math.max(PROB_MIN, p));

/**
 * Pesos do blend para um tamanho de amostra.
 *
 * `n` inválido/ausente devolve os pesos da faixa curta mas com `rotulo`
 * "mercado" — quem chama decide se aplica (ver `calcularBlend`, que exige `n`).
 */
export function pesosDoBlend(tamanhoAmostra: number | null | undefined): PesosBlend {
  const n = Number(tamanhoAmostra);
  if (!Number.isFinite(n) || n <= 0) {
    return {
      modelo: PESO_MODELO_BAIXO,
      mercado: +(1 - PESO_MODELO_BAIXO).toFixed(4),
      rotulo: "mercado",
      motivo: "Amostra desconhecida — sem base para pesar o modelo.",
    };
  }
  if (n < AMOSTRA_BAIXA) {
    return {
      modelo: PESO_MODELO_BAIXO,
      mercado: +(1 - PESO_MODELO_BAIXO).toFixed(4),
      rotulo: "mercado",
      motivo: `${n} jogo(s) de amostra (< ${AMOSTRA_BAIXA}): o mercado carrega ${Math.round((1 - PESO_MODELO_BAIXO) * 100)}%.`,
    };
  }
  if (n > AMOSTRA_ALTA) {
    return {
      modelo: PESO_MODELO_ALTO,
      mercado: +(1 - PESO_MODELO_ALTO).toFixed(4),
      rotulo: "modelo",
      motivo: `${n} jogos de amostra (> ${AMOSTRA_ALTA}): o modelo carrega ${Math.round(PESO_MODELO_ALTO * 100)}%.`,
    };
  }
  // 10..20: interpolação linear do peso do modelo (0,40 → 0,70).
  const t = (n - AMOSTRA_BAIXA) / (AMOSTRA_ALTA - AMOSTRA_BAIXA);
  const modelo = +(PESO_MODELO_BAIXO + (PESO_MODELO_ALTO - PESO_MODELO_BAIXO) * t).toFixed(4);
  return {
    modelo,
    mercado: +(1 - modelo).toFixed(4),
    rotulo: "transicao",
    motivo: `${n} jogos de amostra: modelo ${Math.round(modelo * 100)}% / mercado ${Math.round((1 - modelo) * 100)}%.`,
  };
}

export type ResultadoBlend = {
  /** Probabilidade final a publicar (modelo, mercado ou a mistura). */
  p: number;
  pesos: PesosBlend;
  /** `false` quando algum lado faltou e a probabilidade é a do modelo. */
  aplicado: boolean;
  /** Probabilidade do modelo, arredondada — para a UI abrir a conta. */
  probModelo: number;
  /** Probabilidade justa do mercado usada, ou `null`. */
  probMercado: number | null;
};

const valido = (p: unknown): p is number =>
  Number.isFinite(Number(p)) && Number(p) > 0 && Number(p) < 1;

/**
 * Mistura probabilidade do modelo com a probabilidade justa do mercado.
 *
 * Devolve sempre um número utilizável em (0, 1). Quando o blend não se aplica,
 * `p` é a probabilidade do modelo (um dos lados foi `null`/inválido).
 */
export function calcularBlend(
  probModelo: number,
  probMercado: number | null | undefined,
  tamanhoAmostra: number | null | undefined,
): ResultadoBlend {
  const modelo = Number(probModelo);
  const pesos = pesosDoBlend(tamanhoAmostra);
  const semModelo = { p: clampProb(valido(modelo) ? modelo : 0.5), pesos, aplicado: false, probModelo: clampProb(valido(modelo) ? modelo : 0.5), probMercado: null };

  // Amostra desconhecida → não há regra para pesar. Devolve o modelo.
  if (tamanhoAmostra == null || !Number.isFinite(Number(tamanhoAmostra))) {
    return { ...semModelo, pesos: { ...pesos, motivo: "Sem amostra informada — blend inativo." } };
  }
  if (!valido(modelo) || !valido(probMercado)) return semModelo;

  const mercado = Number(probMercado);
  const p = clampProb(pesos.modelo * modelo + pesos.mercado * mercado);
  return {
    p: +p.toFixed(4),
    pesos,
    aplicado: true,
    probModelo: +modelo.toFixed(4),
    probMercado: +mercado.toFixed(4),
  };
}

/**
 * Edge (modelo − mercado) depois do blend. Nunca maior que o edge original em
 * módulo: o blend encolhe a divergência, não inventa valor.
 */
export function edgeDepoisDoBlend(probModelo: number, probMercado: number, tamanhoAmostra: number | null | undefined): number {
  const b = calcularBlend(probModelo, probMercado, tamanhoAmostra);
  if (!b.aplicado || b.probMercado == null) return 0;
  return +(b.p - b.probMercado).toFixed(4);
}
