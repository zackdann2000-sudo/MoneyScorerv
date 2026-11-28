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

/* =============================================================================
   EXIBIÇÃO — "elenco base" quando a API não publicou a escalação.

   O fallback tem 20 nomes por time (3 GOL, 6 ZAG, 6 MEI, 5 ATA), não um XI com
   formação. Por isso ele NUNCA é desenhado no campo tático: vira uma lista por
   posição, com selo de "elenco base" e asterisco em quem a fonte não confirmou.
   ========================================================================== */

/** Linha de `fallback_team_map` como o resolvedor precisa ver. */
export type TimeNoMapa = {
  teamKey: string;
  teamName: string;
  countryCode?: string;
  division?: number;
  /** Id do clube na fonte oficial (ESPN). Nulo = ainda não ligado. */
  externalTeamId?: string | null;
};

/**
 * Acha o time do arquivo ("br_0") a partir do que a partida oferece.
 *
 * ORDEM OBRIGATÓRIA, e é isso que o teste protege:
 *   1. `externalTeamId` — vínculo estável, imune a mudança de grafia do nome;
 *   2. nome exato normalizado — só quando o id não está mapeado;
 *   3. nada — e aí o fallback NÃO serve plantel (melhor vazio que o time errado).
 *
 * Se o id aponta para um clube e o nome para outro, o ID vence: a fonte pode
 * escrever "Sporting" e "Sporting CP", mas o id é o mesmo número.
 */
export function resolverTimeNoMapa<T extends TimeNoMapa>(
  mapa: T[] | null | undefined,
  ids: { externalTeamId?: string | null; teamName?: string | null }
): T | null {
  const times = Array.isArray(mapa) ? mapa.filter(Boolean) : [];
  if (!times.length) return null;

  const externo = String(ids?.externalTeamId ?? "").trim();
  if (externo) {
    const porId = times.find((t) => String(t.externalTeamId ?? "").trim() === externo);
    if (porId) return porId;
  }

  const alvo = normName(String(ids?.teamName ?? ""));
  if (alvo) {
    const porNome = times.filter((t) => normName(t.teamName) === alvo);
    /* Nome repetido no mapa (ex.: Fortaleza em br_16 e br_22) NÃO resolve:
       dois slots reivindicam o mesmo clube e não há como saber qual plantel é
       o da partida. Só o `external_team_id` desempata. Melhor vazio que o
       elenco do time errado. */
    if (porNome.length === 1) return porNome[0];
    return null;
  }

  return null;
}

export type JogadorExibicao = { name: string; naoVerificado: boolean };
export type GrupoPosicao = { posicao: Posicao; jogadores: JogadorExibicao[] };

export type ElencoBase = {
  teamKey: string;
  teamName: string;
  countryCode: string;
  division: number;
  /** Sempre na ordem GOL → ZAG → MEI → ATA; grupo vazio é omitido. */
  grupos: GrupoPosicao[];
  total: number;
  naoVerificados: number;
};

/**
 * Agrupa o plantel de fallback para exibição.
 *
 * - ordem fixa de posição (a mesma do arquivo);
 * - dentro do grupo, ordem alfabética (o banco já vem assim, mas não confiamos);
 * - nome exibido sem `*` e `naoVerificado` marcando o caso;
 * - dedup defensivo por (posição, nome normalizado) — nunca colapsa homônimos de
 *   posições diferentes, que são pessoas distintas.
 */
export function elencoBaseParaExibicao(
  time: { teamKey: string; teamName: string; countryCode?: string; division?: number },
  jogadores: FallbackPlayer[] | null | undefined
): ElencoBase | null {
  const lista = (Array.isArray(jogadores) ? jogadores : []).filter(
    (j) => j && normName(j.name) && POSICOES.includes(j.position)
  );
  if (!lista.length) return null;

  const vistos = new Set<string>();
  const porPosicao = new Map<Posicao, JogadorExibicao[]>();
  let naoVerificados = 0;

  for (const j of lista) {
    const chave = `${j.position}|${normName(j.name)}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const naoVerificado = j.verified === false;
    if (naoVerificado) naoVerificados++;
    const grupo = porPosicao.get(j.position) ?? [];
    grupo.push({ name: cleanPlayerName(j.name), naoVerificado });
    porPosicao.set(j.position, grupo);
  }

  const grupos: GrupoPosicao[] = POSICOES.filter((p) => porPosicao.has(p)).map((posicao) => ({
    posicao,
    jogadores: (porPosicao.get(posicao) ?? []).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
  }));

  return {
    teamKey: time.teamKey,
    teamName: time.teamName,
    countryCode: time.countryCode ?? "",
    division: time.division ?? 0,
    grupos,
    total: vistos.size,
    naoVerificados,
  };
}
