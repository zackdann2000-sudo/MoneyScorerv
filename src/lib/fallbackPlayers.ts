/**
 * Merge plantel da API × plantel de fallback (arquivo Boleiros v6).
 *
 * Regra de ouro do módulo: a API é sempre a fonte primária. O fallback só
 * PREENCHE espaço vazio — ele nunca substitui, nunca reordena e nunca edita um
 * jogador que a API já trouxe. Se a API tem "Pedro" no ataque, o "Pedro" do
 * fallback é descartado mesmo que a posição discorde.
 *
 * Módulo puro (sem db, fetch ou next) para poder rodar na suíte unitária.
 * A leitura do banco mora em `fallbackPlayersDb.ts`.
 */
import { cleanPlayerName, normName } from "./playerKey";

export const POSICOES = ["GOL", "ZAG", "MEI", "ATA"] as const;
export type Posicao = (typeof POSICOES)[number];

/** Linha de `fallback_players` já tipada, como sai do banco. */
export type FallbackPlayer = {
  teamKey: string;
  countryCode: string;
  division: number;
  position: Posicao;
  /** Nome como está no arquivo, com o `*` quando não verificado. */
  name: string;
  nameNorm: string;
  verified: boolean;
};

/** Jogador de fallback pronto para a tela — `origem` diz de onde ele veio. */
export type FallbackPlayerView = FallbackPlayer & {
  origem: "fallback";
  /** Aviso de UI: name terminava em `*` na fonte original. */
  naoVerificado: boolean;
};

/** Qualquer jogador que a API devolva; só `name`/`short` importam aqui. */
export type ApiPlayerLike = { name?: string; short?: string } & Record<string, unknown>;

export type MergeSquadResult<T extends ApiPlayerLike> = {
  /** API primeiro (intacta), fallback só o que faltava, no fim. */
  squad: (T | FallbackPlayerView)[];
  /** `api` quando não sobrou nada do fallback; `fallback` quando a API veio vazia. */
  fonte: "api" | "misto" | "fallback";
  apiCount: number;
  fallbackAdicionado: number;
  /** Descartados por já existirem na API (nome normalizado igual). */
  fallbackDescartado: number;
  /** Duplicados dentro do próprio fallback (mesma posição + mesmo nome). */
  fallbackDuplicado: number;
};

/**
 * Nomes que identificam um jogador da API. Usa `name` e `short` porque a
 * escalação do ESPN às vezes traz só o apelido no `short` ("L. Ortiz").
 */
function chavesDoApi(p: ApiPlayerLike): string[] {
  const out: string[] = [];
  for (const campo of [p.name, p.short]) {
    const k = normName(String(campo ?? ""));
    if (k) out.push(k);
  }
  return out;
}

/**
 * Junta o plantel da API com o fallback, sem inventar nada.
 *
 * - API intocada e na frente: os objetos recebidos voltam por referência.
 * - Fallback entra só para nome (normalizado) que a API não tem.
 * - Dedup interno do fallback por (posição, nome) — o arquivo tem 3 casos de
 *   sobrenome repetido no mesmo time (sa_7, sa_13) e eles são pessoas
 *   diferentes, então a posição faz parte da chave.
 */
export function mergeSquad<T extends ApiPlayerLike>(
  api: T[] | null | undefined,
  fallback: FallbackPlayer[] | null | undefined
): MergeSquadResult<T> {
  const listaApi = Array.isArray(api) ? api.filter(Boolean) : [];
  const listaFallback = Array.isArray(fallback) ? fallback.filter(Boolean) : [];

  const naApi = new Set<string>();
  for (const p of listaApi) for (const k of chavesDoApi(p)) naApi.add(k);

  const jaNoFallback = new Set<string>();
  const adicionados: FallbackPlayerView[] = [];
  let descartado = 0;
  let duplicado = 0;

  for (const f of listaFallback) {
    const nomeNorm = f.nameNorm || normName(f.name);
    if (!nomeNorm) continue;

    const chaveInterna = `${f.position}|${nomeNorm}`;
    if (jaNoFallback.has(chaveInterna)) {
      duplicado++;
      continue;
    }
    jaNoFallback.add(chaveInterna);

    if (naApi.has(nomeNorm)) {
      descartado++;
      continue;
    }

    adicionados.push({
      ...f,
      name: cleanPlayerName(f.name),
      nameNorm: nomeNorm,
      origem: "fallback",
      naoVerificado: f.verified === false,
    });
  }

  const fonte: MergeSquadResult<T>["fonte"] =
    listaApi.length === 0 ? (adicionados.length ? "fallback" : "api") : adicionados.length ? "misto" : "api";

  return {
    squad: [...listaApi, ...adicionados],
    fonte,
    apiCount: listaApi.length,
    fallbackAdicionado: adicionados.length,
    fallbackDescartado: descartado,
    fallbackDuplicado: duplicado,
  };
}

/** `true` quando o item é do fallback (para a UI marcar com `*`/aviso). */
export function ehFallback<T extends ApiPlayerLike>(
  p: T | FallbackPlayerView
): p is FallbackPlayerView {
  return (p as FallbackPlayerView).origem === "fallback";
}
