/**
 * IMPACTO DA ESCALAÇÃO NO λ — módulo PURO (sem db, sem fetch, sem next).
 *
 * ## O que este módulo responde
 *
 * Duas ausências mudam o jogo de um jeito que a média do time não captura:
 *
 *   1. o **artilheiro** (top 3 em gols do elenco) começa no banco ou está fora
 *      → o próprio λ de ataque cai `PENALIDADE_ARTILHEIRO` (−15%);
 *   2. o **goleiro titular** está fora → o λ do **adversário** sobe
 *      `BONUS_SEM_GOLEIRO` (+10%).
 *
 * As duas regras olham a escalação publicada (`hub_lineup_player`: role
 * `xi`/`bench`/`sidelined`) + a estatística da temporada (`hub_player_stat`).
 * Nada de heurística de nome: se o fornecedor não publicou o XI, o lado não
 * entra na regra.
 *
 * ## Regra de Ouro do projeto
 *
 * Sem escalação publicada, fator 1,00 e nenhum aviso. Nunca "provavelmente
 * desfalcado". Time sem estatística de gols no banco também não entra: sem a
 * lista de artilheiros não existe "artilheiro ausente".
 *
 * ## Por que não é dupla contagem com `lib/desfalqueLambda`
 *
 * O `desfalqueLambda` já desconta o λ de quem está `sidelined`, proporcional às
 * participações em gol. Se o artilheiro ausente já estiver nessa lista, o
 * −15% deste módulo NÃO é somado em cima (o chamador passa `jaDescontados`), e
 * o aviso diz que a ausência já foi contabilizada — em vez de tirar 15% duas
 * vezes pela mesma pessoa.
 */

/** Penalidade no λ de ataque do time sem o artilheiro. */
export const PENALIDADE_ARTILHEIRO = 0.15;
/** Bônus no λ do adversário quando o goleiro titular está fora. */
export const BONUS_SEM_GOLEIRO = 0.1;
/** Quantos goleadores do elenco contam como "artilheiro" para a regra. */
export const TOP_ARTILHEIROS = 3;

/** Um jogador como a escalação + a estatística da temporada entregam. */
export type JogadorDoElenco = {
  nome: string;
  /** "Goalkeeper", "GOL", "Defender", "Midfielder", "Attacker"… */
  posicao?: string | null;
  /** `xi` | `bench` | `sidelined` (linha ausente = não publicado). */
  role?: "xi" | "bench" | "sidelined" | string | null;
  gols?: number | null;
  minutos?: number | null;
};

export type ElencoDoJogo = { casa: JogadorDoElenco[]; fora: JogadorDoElenco[] };

export type Ausente = {
  jogador: string;
  gols: number;
  /** Como o fornecedor publicou a ausência do XI. */
  situacao: "banco" | "fora";
  /** `true` quando o efeito no λ já veio do `desfalqueLambda`. */
  jaDescontado: boolean;
};

export type GoleiroAusente = {
  jogador: string;
  situacao: "banco" | "fora";
};

export type AjusteAusencias = {
  /** Multiplicador final do λ do mandante. */
  fatorCasa: number;
  /** Multiplicador final do λ do visitante. */
  fatorFora: number;
  artilheiroCasa: Ausente | null;
  artilheiroFora: Ausente | null;
  goleiroCasa: GoleiroAusente | null;
  goleiroFora: GoleiroAusente | null;
  /** `true` quando algum λ se moveu. */
  aplicado: boolean;
  /** Uma linha por ausência com efeito (ou já contabilizada), prontas para a tela. */
  avisos: string[];
  aviso: string | null;
};

const normaliza = (v: unknown): string =>
  typeof v === "string"
    ? v
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()
    : "";

const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};

/** Posições que o fornecedor usa para goleiro (PT, EN, ES, DE). */
const MARCADORES_GOLEIRO = ["gol", "gk", "keeper", "portero", "arquero", "guardameta", "torwart"];

/** `true` quando a posição publicada é de goleiro. */
export function ehGoleiro(posicao: string | null | undefined): boolean {
  const p = normaliza(posicao);
  if (!p) return false;
  return MARCADORES_GOLEIRO.some((alvo) => p.includes(alvo));
}

/** `true` quando o fornecedor publicou o XI deste lado (base de toda a regra). */
export function temEscalacaoPublicada(elenco: JogadorDoElenco[] | null | undefined): boolean {
  return Array.isArray(elenco) && elenco.some((p) => normaliza(p?.role) === "xi");
}

/** Situação do jogador fora do XI, ou `null` quando ele está entre os titulares. */
function situacaoForaDoXi(jogador: JogadorDoElenco): "banco" | "fora" | null {
  const role = normaliza(jogador?.role);
  if (role === "xi") return null;
  if (role === "bench") return "banco";
  if (role === "sidelined") return "fora";
  /* Role ausente/vazio: não sabemos — Regra de Ouro, não inventa desfalque. */
  return null;
}

/**
 * Artilheiro ausente do XI — o primeiro dos `TOP_ARTILHEIROS` que não começa
 * jogando. `null` quando todos os goleadores do elenco começam jogando (ou
 * quando não há gols publicados / escalação publicada).
 */
export function artilheiroForaDoXi(elenco: JogadorDoElenco[] | null | undefined): Ausente | null {
  if (!temEscalacaoPublicada(elenco)) return null;
  const comGols = (elenco ?? [])
    .map((p) => ({ p, gols: num(p?.gols) ?? 0 }))
    .filter((x) => x.gols > 0)
    .sort((a, b) => b.gols - a.gols || (num(b.p?.minutos) ?? 0) - (num(a.p?.minutos) ?? 0));
  if (!comGols.length) return null;

  for (const { p, gols } of comGols.slice(0, TOP_ARTILHEIROS)) {
    const situacao = situacaoForaDoXi(p);
    if (!situacao) continue;
    const nome = String(p?.nome ?? "").trim() || "artilheiro";
    return { jogador: nome, gols, situacao, jaDescontado: false };
  }
  return null;
}

/**
 * Goleiro titular fora — o goleiro mais utilizado (minutos da temporada) que
 * não começa jogando. Sem minutos publicados não há como dizer quem é o
 * titular, então a regra não se aplica.
 */
export function goleiroTitularFora(elenco: JogadorDoElenco[] | null | undefined): GoleiroAusente | null {
  if (!temEscalacaoPublicada(elenco)) return null;
  const goleiros = (elenco ?? [])
    .filter((p) => ehGoleiro(p?.posicao))
    .map((p) => ({ p, minutos: num(p?.minutos) ?? 0 }))
    .sort((a, b) => b.minutos - a.minutos);
  if (!goleiros.length) return null;
  /* Nenhum minuto no banco → não sabemos quem é o titular. */
  if (goleiros[0].minutos <= 0) return null;

  const situacao = situacaoForaDoXi(goleiros[0].p);
  if (!situacao) return null;
  return { jogador: String(goleiros[0].p?.nome ?? "").trim() || "goleiro", situacao };
}

/**
 * Ajuste completo de um jogo.
 *
 * `jaDescontados` são os nomes que o `desfalqueLambda` já descontou do mesmo
 * lado — o artilheiro que aparece ali não recebe o −15% de novo.
 *
 * Nunca lança: escalação ausente/vazia devolve fator 1,00 e nenhum aviso.
 */
export function ajusteDeAusencias(
  escalacao: ElencoDoJogo | null | undefined,
  nomes?: { timeCasa: string; timeFora: string; jaDescontadosCasa?: string[] | null; jaDescontadosFora?: string[] | null },
): AjusteAusencias {
  const timeCasa = String(nomes?.timeCasa ?? "").trim() || "Mandante";
  const timeFora = String(nomes?.timeFora ?? "").trim() || "Visitante";
  const casa = Array.isArray(escalacao?.casa) ? escalacao!.casa : [];
  const fora = Array.isArray(escalacao?.fora) ? escalacao!.fora : [];

  const descontadosCasa = new Set((nomes?.jaDescontadosCasa ?? []).map(normaliza).filter(Boolean));
  const descontadosFora = new Set((nomes?.jaDescontadosFora ?? []).map(normaliza).filter(Boolean));

  const artilheiroCasa = artilheiroForaDoXi(casa);
  const artilheiroFora = artilheiroForaDoXi(fora);
  const goleiroCasa = goleiroTitularFora(casa);
  const goleiroFora = goleiroTitularFora(fora);

  const jaCasa = artilheiroCasa != null && descontadosCasa.has(normaliza(artilheiroCasa.jogador));
  const jaFora = artilheiroFora != null && descontadosFora.has(normaliza(artilheiroFora.jogador));

  const descontoCasa = artilheiroCasa && !jaCasa ? 1 - PENALIDADE_ARTILHEIRO : 1;
  const descontoFora = artilheiroFora && !jaFora ? 1 - PENALIDADE_ARTILHEIRO : 1;
  const bonusGoleiroCasa = goleiroFora ? 1 + BONUS_SEM_GOLEIRO : 1; /* GK do visitante fora → λ casa sobe */
  const bonusGoleiroFora = goleiroCasa ? 1 + BONUS_SEM_GOLEIRO : 1;

  const fatorCasa = +(descontoCasa * bonusGoleiroCasa).toFixed(4);
  const fatorFora = +(descontoFora * bonusGoleiroFora).toFixed(4);

  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const avisos: string[] = [];

  if (artilheiroCasa) {
    const onde = artilheiroCasa.situacao === "banco" ? "no banco" : "fora";
    avisos.push(
      jaCasa
        ? `Desfalque: ${timeCasa} sem o artilheiro ${artilheiroCasa.jogador} (${artilheiroCasa.gols} gols, ${onde}) — já contabilizado no ajuste de desfalques.`
        : `Desfalque: ${timeCasa} sem o artilheiro ${artilheiroCasa.jogador} (${artilheiroCasa.gols} gols, ${onde}) — λ ${timeCasa} −${pct(PENALIDADE_ARTILHEIRO)}.`,
    );
  }
  if (artilheiroFora) {
    const onde = artilheiroFora.situacao === "banco" ? "no banco" : "fora";
    avisos.push(
      jaFora
        ? `Desfalque: ${timeFora} sem o artilheiro ${artilheiroFora.jogador} (${artilheiroFora.gols} gols, ${onde}) — já contabilizado no ajuste de desfalques.`
        : `Desfalque: ${timeFora} sem o artilheiro ${artilheiroFora.jogador} (${artilheiroFora.gols} gols, ${onde}) — λ ${timeFora} −${pct(PENALIDADE_ARTILHEIRO)}.`,
    );
  }
  if (goleiroCasa) {
    avisos.push(
      `Desfalque: ${timeCasa} sem o goleiro titular ${goleiroCasa.jogador} (${goleiroCasa.situacao === "banco" ? "banco" : "fora"}) — λ ${timeFora} +${pct(BONUS_SEM_GOLEIRO)}.`,
    );
  }
  if (goleiroFora) {
    avisos.push(
      `Desfalque: ${timeFora} sem o goleiro titular ${goleiroFora.jogador} (${goleiroFora.situacao === "banco" ? "banco" : "fora"}) — λ ${timeCasa} +${pct(BONUS_SEM_GOLEIRO)}.`,
    );
  }

  return {
    fatorCasa,
    fatorFora,
    artilheiroCasa: artilheiroCasa ? { ...artilheiroCasa, jaDescontado: jaCasa } : null,
    artilheiroFora: artilheiroFora ? { ...artilheiroFora, jaDescontado: jaFora } : null,
    goleiroCasa,
    goleiroFora,
    aplicado: fatorCasa !== 1 || fatorFora !== 1,
    avisos,
    aviso: avisos.length ? avisos.join(" ") : null,
  };
}
