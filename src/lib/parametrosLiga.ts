/**
 * PARÂMETROS ESTRUTURAIS DA LIGA — média de gols e vantagem de mando medidas.
 *
 * ## O problema que isto resolve (S1 do diagnóstico)
 *
 * O motor publicava `leagueAvgGoals = 2.65` e `HOME_ADV = 1.18` / `AWAY_ADJ =
 * 0.92` como constantes para TODA competição. Numa liga de 2,20 gols/jogo e numa
 * de 3,10 gols/jogo o motor publicava o mesmo over 2,5 de 52,6%, quando o valor
 * correto é 40,7% e 63,1% — erro de 12 p.p. nos dois sentidos. Como todo λ é
 *
 *     λ = (ℓ/2) · (força de quem ataca) · (força de quem defende) · mando
 *
 * errar ℓ e o mando é erro multiplicativo em TODOS os mercados ao mesmo tempo.
 * É o maior viés sistemático que o motor tinha, e o mais barato de corrigir.
 *
 * ## Empirical Bayes (é o que impede o remédio de virar doença)
 *
 * Uma liga com 4 jogos não tem média: tem ruído. Então o valor medido entra
 * **encolhido** para o prior global, com o mesmo formato do `shrink` do λ:
 *
 *     ℓ̂ = (n · ℓ_liga + k · ℓ_prior) / (n + k)        k = 30 jogos virtuais
 *
 * Com 30 jogos a liga já carrega metade do peso; com 300, 91%. O prior nunca é
 * descartado — e com poucos jogos o motor volta sozinho ao número de antes.
 *
 * ## O mando como RAZÃO, não como dois números soltos
 *
 * O par de mando do motor (1,18 / 0,92) não é arbitrário: o que ele codifica é
 * uma razão de 1,2826 entre gols do mandante e do visitante. Medir os dois
 * lados de forma independente deixaria a soma do par mudar, e aí o motor
 * alteraria o NÍVEL de gols da liga por acidente (a soma é o que fixa o total).
 * Por isso aqui se mede a razão e se reconstrói o par com a MESMA soma 2,10:
 *
 *     mandoCasa = 2,10 · r / (1 + r)        mandoFora = 2,10 / (1 + r)
 *
 * Com r = 1,2826 sai exatamente 1,18 / 0,92 — o par prior é ponto fixo da
 * fórmula. Correção de viés sem mudar o nível de gols por tabela.
 *
 * ## Contrato
 *
 * - PURO: sem banco, sem rede, sem `Date.now()`. A leitura do `hub_fixture`
 *   mora em `parametrosLigaDados.ts`.
 * - Sem jogo válido, ou amostra abaixo de `MIN_JOGOS_LIGA`, devolve o prior
 *   inteiro (`fonte: "prior"`) — nada muda no motor.
 * - Jogo com gol ausente/negativo/NaN não conta: nunca se inventa resultado.
 * - Determinístico e arredondado (2 casas nos gols, 3 no par de mando).
 */
import { AWAY_ADJ, HOME_ADV } from "./model";

/** Média de gols por jogo do prior global — o número que estava fixo no motor. */
export const GOLS_PRIOR_GLOBAL = 2.65;

/**
 * Soma dos multiplicadores de mando (1,18 + 0,92 = 2,10).
 *
 * É o invariante que esta unidade preserva: mexer no mando muda o REPARTO entre
 * casa e fora, nunca o total de gols da liga.
 */
export const SOMA_MANDO = HOME_ADV + AWAY_ADJ;

/** Razão mandante/visitante do prior (1,18 / 0,92 = 1,2826). */
export const RAZAO_MANDO_PRIOR = HOME_ADV / AWAY_ADJ;

/** Jogos "virtuais" do prior global na conta do empirical Bayes. */
export const K_JOGOS_PRIOR = 30;

/** Amostra mínima para os parâmetros da liga valerem alguma coisa. */
export const MIN_JOGOS_LIGA = 6;

/**
 * Faixa de razão de mando aceita.
 *
 * O piso 1.0 existe porque casa pior que fora é ruído de amostra em qualquer
 * liga real; o teto 1.8 fica acima do extremo histórico observado (Brasileirão
 * Série A ~1,45) e evita que uma temporada curta com 3 jogos em casa distorça
 * todo o λ.
 */
export const RAZAO_MIN = 1.0;
export const RAZAO_MAX = 1.8;

/** Jogo finalizado da liga — só o que a conta precisa. */
export type JogoLiga = { homeGoals?: number | string | null; awayGoals?: number | string | null };

export type ParametrosLiga = {
  /** Média de gols por jogo (os dois lados), já encolhida para o prior. */
  mediaGols: number;
  /** Gols por jogo do mandante implícitos no par de mando. */
  mediaGolsCasa: number;
  /** Gols por jogo do visitante implícitos no par de mando. */
  mediaGolsFora: number;
  /** Multiplicador do mandante (1,18 = par prior). */
  mandoCasa: number;
  /** Multiplicador do visitante (0,92 = par prior). */
  mandoFora: number;
  /** Razão mandante/visitante usada (já clampada e encolhida). */
  razaoMando: number;
  /** Jogos válidos que entraram na conta. */
  jogos: number;
  /** `true` quando a amostra passou de `MIN_JOGOS_LIGA`: os parâmetros são da liga. */
  medido: boolean;
  /** Peso da liga contra o prior, 0..1 (`n / (n + k)`). Nunca chega a 1. */
  pesoLiga: number;
  /** De onde vieram os números publicados. */
  fonte: "liga" | "prior";
};

const round2 = (v: number) => Math.round(v * 100) / 100;
const round3 = (v: number) => Math.round(v * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Gols válidos de um lado: número finito e não negativo. `null` se não der. */
function gols(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/**
 * Reconstrói o par de mando a partir da razão, preservando `SOMA_MANDO`.
 *
 * `razao` é clampada na faixa declarada. A soma é sempre exata (fora = 2,10 −
 * casa), o que mantém o nível de gols da liga intacto.
 */
export function razaoParaMando(razao: number | null | undefined): { casa: number; fora: number } {
  const r = clamp(Number.isFinite(Number(razao)) ? Number(razao) : RAZAO_MANDO_PRIOR, RAZAO_MIN, RAZAO_MAX);
  const casa = round3((SOMA_MANDO * r) / (1 + r));
  return { casa, fora: round3(SOMA_MANDO - casa) };
}

/** Parâmetros do prior global — o comportamento histórico do motor. */
function parDoPrior(jogos: number): ParametrosLiga {
  const par = razaoParaMando(RAZAO_MANDO_PRIOR);
  return {
    mediaGols: GOLS_PRIOR_GLOBAL,
    mediaGolsCasa: round2((GOLS_PRIOR_GLOBAL / 2) * par.casa),
    mediaGolsFora: round2((GOLS_PRIOR_GLOBAL / 2) * par.fora),
    mandoCasa: par.casa,
    mandoFora: par.fora,
    razaoMando: round3(RAZAO_MANDO_PRIOR),
    jogos,
    medido: false,
    pesoLiga: round3(jogos / (jogos + K_JOGOS_PRIOR)),
    fonte: "prior",
  };
}

/**
 * Parâmetros de uma liga a partir dos jogos finalizados dela.
 *
 * `opcoes.prior` permite medir contra outro prior global (útil em teste e em
 * ligas de nível muito diferente), sem mudar `K_JOGOS_PRIOR`.
 */
export function parametrosDeLiga(
  jogos: readonly JogoLiga[] | null | undefined,
  opcoes: { prior?: number; k?: number } = {},
): ParametrosLiga {
  const prior = Number.isFinite(Number(opcoes.prior)) && Number(opcoes.prior) > 0 ? Number(opcoes.prior) : GOLS_PRIOR_GLOBAL;
  const k = Number.isFinite(Number(opcoes.k)) && Number(opcoes.k) >= 0 ? Number(opcoes.k) : K_JOGOS_PRIOR;

  let n = 0, total = 0, casa = 0, fora = 0;
  for (const j of jogos ?? []) {
    const h = gols(j?.homeGoals);
    const a = gols(j?.awayGoals);
    if (h == null || a == null) continue;
    n++;
    casa += h;
    fora += a;
    total += h + a;
  }

  if (n < MIN_JOGOS_LIGA) return parDoPrior(n);

  const pesoLiga = n / (n + k);
  const mediaGols = round2((total + k * prior) / (n + k));

  /* Razão bruta. Sem gol do visitante a razão não existe: fica no prior em vez
     de virar infinito (a liga inteira empatando 1-0 é caso de um jogo só). */
  const razaoBruta = fora > 0 ? casa / fora : RAZAO_MANDO_PRIOR;
  const razaoMedida = clamp(razaoBruta, RAZAO_MIN, RAZAO_MAX);
  const razaoMando = round3(RAZAO_MANDO_PRIOR + pesoLiga * (razaoMedida - RAZAO_MANDO_PRIOR));
  const par = razaoParaMando(razaoMando);

  return {
    mediaGols,
    mediaGolsCasa: round2((mediaGols / 2) * par.casa),
    mediaGolsFora: round2((mediaGols / 2) * par.fora),
    mandoCasa: par.casa,
    mandoFora: par.fora,
    razaoMando,
    jogos: n,
    medido: n >= MIN_JOGOS_LIGA,
    pesoLiga: round3(pesoLiga),
    fonte: "liga",
  };
}
