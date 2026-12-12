/**
 * FILTRO DE VALOR MÍNIMO — camada de EXIBIÇÃO (não é motor).
 *
 * Módulo puro (sem React, sem I/O) usado só para decidir o que a tela mostra e
 * o que a tela DESTACA. Nenhuma probabilidade é recalculada aqui: elas chegam
 * prontas do motor (Poisson, Daniel Tips Score, edge real).
 *
 * ## Por que ele existe
 *
 * "96% de acerto" soa impressionante e não paga o risco: o preço justo de 96%
 * é 1,04 — e com a margem da casa a odd real fica abaixo disso. Publicar isso
 * como "Elite" é vender certeza que não existe no bolso. Então:
 *
 *  - probabilidade acima de `PROB_VALOR_MAX` (> 90%) só continua na tela se
 *    houver EV positivo de verdade na odd da âncora;
 *  - sem odd na mão, a odd justa é estimada pela mesma régua do resto do app
 *    (`1 / (taxa − 6%)`) e precisa passar de `ODD_VALOR_MIN`.
 *
 * Regra de ouro: nada é arredondado para cima. Empate técnico (odd justa igual
 * ao mínimo) fica FORA — preferimos esconder uma linha boa a destacar uma ruim.
 */

/** Acima disso o preço justo fica ≤ 1,11: prêmio que não paga o risco. */
export const PROB_VALOR_MAX = 0.9;

/**
 * Odd mínima para a linha merecer destaque ("valor", não espelho).
 *
 * Calibrado pelo próprio teto de 90%: a odd justa de 90% de acerto é 1,19.
 * Ou seja, acima de 90% a linha só continua se a odd REAL for melhor que 1,19
 * — abaixo disso o prêmio não paga o risco, por mais bonito que seja o acerto.
 */
export const ODD_VALOR_MIN = 1.19;

/** Margem de referência da "odd justa" — a mesma divulgada no rodapé das telas. */
export const MARGEM_ODD_JUSTA = 0.06;

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Odd justa a partir da probabilidade/taxa observada, com a margem do app.
 * `null` quando a probabilidade não permite calcular (≤ margem ou fora de 0..1).
 */
export function oddJustaDe(prob: number | null | undefined): number | null {
  if (prob == null || !Number.isFinite(prob) || prob <= MARGEM_ODD_JUSTA || prob > 1) return null;
  return r2(1 / (prob - MARGEM_ODD_JUSTA));
}

/**
 * `true` quando a probabilidade é alta demais para o preço — ou seja, a linha
 * não tem valor e deve ficar fora da lista / perder o selo de destaque.
 *
 * Duas portas, nesta ordem:
 *  1. preço baixo: a odd (real, ou a justa quando não há cotação) não passa de
 *     `ODD_VALOR_MIN` — 96% a 1,05 é acerto caro, não achado;
 *  2. com odd real cotada, o EV ainda precisa ser positivo (prob × odd − 1 > 0).
 *
 * Abaixo do teto de probabilidade nada é escondido: 60% a 2,10 continua na tela.
 */
export function semValor(prob: number | null | undefined, odd?: number | null): boolean {
  if (prob == null || !Number.isFinite(prob) || prob <= PROB_VALOR_MAX) return false;
  const cotada = odd != null && Number.isFinite(odd) && odd > 1 ? odd : null;
  const preco = cotada ?? oddJustaDe(prob);
  if (preco == null || preco < ODD_VALOR_MIN) return true;
  return cotada != null && prob * cotada - 1 <= 0;
}

/** Mesma decisão a partir de uma porcentagem inteira (0..100), como a do Daniel Tips. */
export function semValorPct(pct: number | null | undefined, odd?: number | null): boolean {
  if (pct == null || !Number.isFinite(pct)) return false;
  return semValor(pct / 100, odd);
}
