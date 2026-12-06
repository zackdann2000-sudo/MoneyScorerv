/**
 * Regras PURAS sobre a amostra que alimenta o motor (sem banco, sem rede).
 *
 * Por que este arquivo existe: o sintoma que apareceu em produção foi "todos
 * os jogos da liga com a mesma análise". A causa não era o motor — era a
 * entrada: sem jogo finalizado no banco, `recentMatches` devolvia lista vazia
 * para os dois times e o motor caía na média da liga, que é a MESMA constante
 * para todo jogo da competição. O sintoma é dado degenerado, não bug de soma.
 *
 * Aqui ficam as duas decisões que impedem isso, isoladas para poderem ser
 * testadas sem tocar o Postgres:
 *  - `amostraUtilizavel`: com 0/0 de histórico não se publica análise.
 *  - `mediaLiga`: média de gols só vale com amostra mínima e com gols; caso
 *    contrário é `null` e quem chama usa o padrão neutro (nunca 0.6/0.6).
 */

/** Jogos finalizados: prorrogação e pênaltis também são resultado. */
export const ESTADOS_FINALIZADOS = ["FT", "AET", "PEN"] as const;

/** Pisos de amostra para a média da liga virar número de verdade. */
export const MIN_JOGOS_MEDIA_LIGA = 6;

/** Média neutra usada quando a liga ainda não tem histórico confiável. */
export const MEDIA_LIGA_PADRAO = 1.35;
export const MEDIA_MANDANTE_PADRAO = 1.5;

export type Amostra = { home: number; away: number };

/**
 * O motor tem alguma coisa específica deste jogo?
 *
 * Com 0/0 o resultado é função só da média da liga — ou seja, igual para todos
 * os jogos da competição. Publicar isso é publicar dado degenerado; a análise
 * não é gerada (o job conta como "skipped" e a UI diz "em preparação").
 */
export function amostraUtilizavel(amostra: Amostra): boolean {
  return Number(amostra.home) > 0 || Number(amostra.away) > 0;
}

/** Piso de jogos por lado para o motor publicar (regra do próprio motor: ≥3). */
export const MIN_JOGOS_MODELO = 3;

/**
 * Bloqueio do λ de fallback: os DOIS lados precisam de histórico mínimo.
 *
 * `amostraUtilizavel` usa OR — basta um lado ter jogo. Isso ainda deixa o outro
 * lado cair em `MEDIA_LIGA_PADRAO`/`MEDIA_MANDANTE_PADRAO` dentro do
 * `runHubModel` (`avg(matches) || lh`), produzindo o vetor neutro repetido
 * 1.425/1.282 que auditamos no banco (27 análises idênticas).
 *
 * Aqui exigimos os dois lados com `min` jogos reais. Sem isso, a análise NÃO é
 * publicada — o job conta como skipped em vez de emitir um número da liga.
 */
export function amostraMinimaParaPublicar(amostra: Amostra, min: number = MIN_JOGOS_MODELO): boolean {
  return Number(amostra.home) >= min && Number(amostra.away) >= min;
}

/**
 * Resumo salvo sem amostra nenhuma — marcado para ser regerado quando houver dado.
 *
 * Três casos contam como "regerar":
 *  1. `sampleHome/sampleAway` ambos 0 — degenerado (média da liga pura);
 *  2. resumo SEM os marcadores — análise gerada antes de eles existirem. Não dá
 *     para saber se tinha amostra, e antes desta correção ela ficava eterna:
 *     `runAnalysisJob` só regera o que esta função marca, então um resumo
 *     legado com o mesmo vetor placeholder em toda a liga nunca seria
 *     substituído, e a liga ficava em `revisao` (noindex) para sempre.
 *     Regerar é seguro: `generateAnalysis` passa antes por `amostraUtilizavel`
 *     e, sem histórico, se recusa a publicar — o pior caso é um "skipped".
 */
export function resumoDeGenerado(resumo: { sampleHome?: number | null; sampleAway?: number | null } | null | undefined): boolean {
  if (!resumo) return false;
  if (resumo.sampleHome == null || resumo.sampleAway == null) return true;
  return Number(resumo.sampleHome) <= 0 && Number(resumo.sampleAway) <= 0;
}

/**
 * Qual análise vale para o jogo: a de MAIOR VERSÃO; empate vai para `Final`.
 *
 * Antes de existir esta função, job e tela usavam regras diferentes e as duas
 * erravam do mesmo jeito: davam prioridade ao TIPO (`Final` manda) sem olhar a
 * versão. Numa fixture com `Final v2` degenerada e `Preview v3` regerada, a
 * escolhida era a Final v2 velha — `resumoDeGenerado` voltava `true` para
 * sempre e o job inseria uma `Preview` nova a cada execução. Era daí que saíam
 * dezenas de linhas em `hub_analysis` com o mesmo resumo. Maior versão ganha:
 * versão só sobe quando o conteúdo é regerado, então a mais alta é a atual.
 */
export function preferirAnalise<T extends { analysisType: string; version: number }>(atual: T | undefined, candidata: T): T {
  if (!atual) return candidata;
  if (candidata.version !== atual.version) return candidata.version > atual.version ? candidata : atual;
  if (atual.analysisType !== "Final" && candidata.analysisType === "Final") return candidata;
  return atual;
}

/**
 * Impressão digital do que a análise publica — sem `version`, `createdAt` nem
 * `id`, que mudam a cada gravação.
 *
 * Serve para o UPSERT ser idempotente: rodar o job duas vezes sobre o mesmo
 * estado do mundo (mesmo histórico, mesmas odds) gera o MESMO conteúdo e não
 * deve criar uma versão nova. As reais (float) são arredondadas para não
 * duplicar por diferença de último dígito na serialização.
 */
export function assinaturaAnalise(input: {
  summary?: unknown;
  confidence?: number | null;
  predictedHomeGoals?: number | null;
  predictedAwayGoals?: number | null;
  keyFactors?: unknown;
  riskFactors?: unknown;
}): string {
  const r = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) ? Number(n.toFixed(6)) : null);
  return JSON.stringify([
    input.summary ?? null,
    r(input.confidence),
    r(input.predictedHomeGoals),
    r(input.predictedAwayGoals),
    input.keyFactors ?? null,
    input.riskFactors ?? null,
  ]);
}

/**
 * Média de gols a partir de soma e contagem.
 *
 * Devolve `null` — e não zero — quando a amostra é pequena ou quando não houve
 * gol algum na amostra: os dois casos são "não sei", e "não sei" tem de virar
 * o padrão neutro, nunca uma liga de 0,6 gol por time que rebaixa todo xG.
 */
export function mediaLiga(totalGols: number, jogos: number, minJogos = MIN_JOGOS_MEDIA_LIGA): number | null {
  if (!Number.isFinite(totalGols) || !Number.isFinite(jogos)) return null;
  if (jogos < minJogos) return null;
  const media = totalGols / jogos;
  if (!Number.isFinite(media) || media <= 0) return null;
  return media;
}
