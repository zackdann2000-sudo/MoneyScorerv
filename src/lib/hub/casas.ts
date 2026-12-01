/**
 * QUAL CASA APARECE NA LISTA.
 *
 * O ingest do Bzzoiro grava as odds agregadas com o rótulo
 * `Consenso (Bzzoiro)` (slug `bzzoiro-consenso`) na mesma tabela
 * `hub_bookmaker_odd` das casas reais. Sem filtro, a lista mostrava
 * "Consenso (Bzzoiro)" como se fosse uma casa — o que destrói a credibilidade
 * do número: o usuário quer saber ONDE a odd existe, e "consenso" não é um
 * lugar para apostar.
 *
 * Regra (a mesma em qualquer tela):
 *   1. Casa real conhecida tem prioridade (Pinnacle, Bet365, Betano...).
 *   2. Qualquer outro nome que NÃO seja agregação também serve.
 *   3. Agregação nunca é exibida — a odd pode ser usada, o nome não.
 *
 * Módulo puro: sem banco, sem rede.
 */

/** Casas com odds verificáveis e reconhecidas pelo público brasileiro. */
const CASAS_CONHECIDAS = [
  "pinnacle",
  "bet365",
  "betfair",
  "betano",
  "1xbet",
  "sportingbet",
  "superbet",
  "betway",
  "estrelabet",
  "novibet",
  "kto",
  "betsson",
  "stake",
  "betnacional",
  "pixbet",
  "galera",
  "seguinte",
  "esportes da sorte",
];

/**
 * Rótulos de AGREGAÇÃO — não são casas. Inclui o vocabulário do fornecedor
 * (`bzzoiro`, `consenso`) e o genérico de mercado (`average`, `média`).
 */
const AGREGADO = /consenso|agregad|aggregat|m[eé]dia|average|bzzoiro|mercado\b|market\b/i;

/** `true` quando o nome é média de mercado, não uma casa. */
export function ehAgregado(nome?: string | null): boolean {
  const n = (nome ?? "").trim();
  return !n || AGREGADO.test(n);
}

/**
 * Nome que pode ir para a tela. Agregação → `null` (a UI mostra só a odd,
 * como se deve: sem casa, sem compromisso).
 */
export function casaVisivel(nome?: string | null): string | null {
  const n = (nome ?? "").trim();
  if (!n || ehAgregado(n)) return null;
  return n;
}

/**
 * Ordem de preferência entre candidatas: menor número vence.
 * Casa conhecida (0..n) → casa desconhecida mas real (100) → agregação (999).
 */
export function prioridadeCasa(nome?: string | null): number {
  const n = (nome ?? "").trim().toLowerCase();
  if (!n || ehAgregado(n)) return 999;
  const i = CASAS_CONHECIDAS.findIndex((c) => n.includes(c));
  return i === -1 ? 100 : i;
}
