/**
 * Líderes da LIGA → tags do jogador (PURO).
 *
 * A ESPN publica, em `/{liga}/statistics`, os blocos `stats[]` de líderes
 * (goalsLeaders, assistsLeaders, shotsLeaders, yellowCardsLeaders, ...), cada um
 * com os atletas do topo da temporada e o valor acumulado. Quando esse payload
 * existe, o card do jogador ganha a tag ("Artilheiro da Liga").
 *
 * Quando NÃO existe (bloco vazio, categoria ausente, id que não casa), nada é
 * inventado: o jogador fica sem tag. Este módulo nunca estima posição.
 *
 * Sem rede, sem banco: recebe o `stats[]` cru que `getLeaders(league)` devolve.
 */

/** Categoria (nome ESPN sem o sufixo "Leaders") → rótulo em português. */
export const ROTULO_CATEGORIA_LIGA: Record<string, string> = {
  goals: "Artilheiro da Liga",
  assists: "Garçom da Liga",
  shots: "Mais finalizações na Liga",
  shotsOnTarget: "Mais chutes no gol na Liga",
  yellowCards: "Mais amarelos na Liga",
  redCards: "Mais vermelhos na Liga",
  saves: "Mais defesas na Liga",
  tackles: "Mais desarmes na Liga",
  foulsCommitted: "Mais faltas cometidas na Liga",
  foulsSuffered: "Mais faltas sofridas na Liga",
  offsides: "Mais impedimentos na Liga",
  interceptions: "Mais interceptações na Liga",
};

/** Até que posição o jogador ainda ganha tag (top 3 é o "pódio"). */
export const ALCANCE_TAG_LIGA = 3;

export type LiderLiga = {
  categoria: string;
  rotulo: string;
  /** Posição na tabela da categoria (1-based). */
  posicao: number;
  /** Valor acumulado publicado pela fonte. */
  valor: number;
};

export type LideresDaLiga = {
  /** athleteId (ESPN) → tags. */
  porId: Record<string, LiderLiga[]>;
  /** Nome normalizado → tags (para cruzar fontes que usam outro id). */
  porNome: Record<string, LiderLiga[]>;
  /** Categorias que vieram com pelo menos um líder. */
  categorias: string[];
};

const normalizaNome = (s: string) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

/**
 * Lê o `stats[]` da ESPN e devolve as tags por atleta.
 *
 * Formatos tolerados (a fonte varia entre ligas/temporadas):
 *   • l.athlete.id / l.athlete.displayName
 *   • l.value numérico ou l.displayValue "12"
 *
 * Bloco sem líder, atleta sem id e valor não numérico são simplesmente
 * ignorados — `alcance` limita quantos por categoria recebem tag.
 */
export function extrairLideres(
  stats: unknown,
  opts: { alcance?: number } = {},
): LideresDaLiga {
  const alcance = Math.max(1, Math.floor(opts.alcance ?? ALCANCE_TAG_LIGA));
  const porId: Record<string, LiderLiga[]> = {};
  const porNome: Record<string, LiderLiga[]> = {};
  const categorias: string[] = [];

  const lista = Array.isArray(stats) ? stats : [];
  for (const bloco of lista as any[]) {
    const categoria = String(bloco?.name || "").replace(/Leaders$/, "");
    if (!categoria) continue;
    const rotulo = ROTULO_CATEGORIA_LIGA[categoria] || String(bloco?.displayName || categoria);
    const lideres: any[] = Array.isArray(bloco?.leaders) ? bloco.leaders : [];
    let marcouCategoria = false;

    for (let i = 0; i < lideres.length && i < alcance; i++) {
      const l = lideres[i];
      const id = String(l?.athlete?.id ?? "");
      const nome = String(l?.athlete?.displayName || l?.athlete?.shortName || "");
      const valor = Number(l?.value ?? Number(String(l?.displayValue ?? "").replace(/[^\d.-]/g, "")));
      if (!Number.isFinite(valor)) continue;
      if (!id && !normalizaNome(nome)) continue; // atleta não identificável → sem tag
      const tag: LiderLiga = { categoria, rotulo, posicao: i + 1, valor };

      if (id) (porId[id] ||= []).push(tag);
      const chaveNome = normalizaNome(nome);
      if (chaveNome) (porNome[chaveNome] ||= []).push(tag);
      marcouCategoria = true;
    }
    if (marcouCategoria) categorias.push(categoria);
  }

  return { porId, porNome, categorias };
}

/**
 * Tags de UM jogador: casa primeiro por id, depois por nome normalizado.
 *
 * Devolve no máximo uma tag por categoria (a melhor posição), com a posição
 * anexada quando não é 1º ("Artilheiro da Liga (2º)").
 */
export function tagsDoJogador(
  lideres: LideresDaLiga | null | undefined,
  jogador: { id?: string | null; nome?: string | null },
): string[] {
  if (!lideres) return [];
  const achados = [
    ...(jogador.id ? lideres.porId[String(jogador.id)] || [] : []),
    ...(jogador.nome ? lideres.porNome[normalizaNome(String(jogador.nome))] || [] : []),
  ];
  if (!achados.length) return [];

  const melhorPorCategoria = new Map<string, LiderLiga>();
  for (const t of achados) {
    const atual = melhorPorCategoria.get(t.categoria);
    if (!atual || t.posicao < atual.posicao) melhorPorCategoria.set(t.categoria, t);
  }
  return [...melhorPorCategoria.values()]
    .sort((a, b) => a.posicao - b.posicao || a.categoria.localeCompare(b.categoria))
    .map((t) => (t.posicao === 1 ? t.rotulo : `${t.rotulo} (${t.posicao}º)`));
}
