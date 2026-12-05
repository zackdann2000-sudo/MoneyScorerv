/**
 * Intervalo de Wilson para uma proporção — módulo PURO, sem banco e sem rede.
 *
 * ## Por que este arquivo existe separado
 *
 * A mesma conta morava dentro de `credibility.ts`, que importa `db` e `espn`.
 * Importar aquilo de um componente de cliente (o card do Daniel Tips Score)
 * arrastaria drizzle/pg para o bundle do navegador — e o teste unitário, que
 * transpila só as camadas puras, quebraria. Aqui a matemática fica isolada,
 * `credibility.ts` reexporta daqui e a implementação continua sendo UMA só.
 *
 * ## O que o número significa
 *
 * Com 8 acertos em 10 jogos, o ponto é 80% — mas a amostra é pequena e o
 * intervalo honesto é largo (~49%–94%). É exatamente isso que o card precisa
 * mostrar para não vender ruído como sinal: "80%, com esta amostra, ainda pode
 * ser 50%".
 */

export type IntervaloWilson = { low: number; high: number };

/**
 * Wilson 95% para `hits` de `n`. `null` quando não há amostra.
 * Valores em fração 0..1, arredondados para 3 casas.
 */
export function wilson(hits: number, n: number, z = 1.96): IntervaloWilson | null {
  if (n <= 0) return null;
  const p = hits / n;
  const z2 = z * z;
  const den = 1 + z2 / n;
  const centre = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
  return {
    low: Math.max(0, Math.round(((centre - margin) / den) * 1000) / 1000),
    high: Math.min(1, Math.round(((centre + margin) / den) * 1000) / 1000),
  };
}

/** Mesmo intervalo em pontos percentuais inteiros (o que a UI mostra). */
export function wilsonPct(hits: number, n: number, z = 1.96): { low: number; high: number } | null {
  const w = wilson(hits, n, z);
  if (!w) return null;
  return { low: Math.round(w.low * 100), high: Math.round(w.high * 100) };
}
