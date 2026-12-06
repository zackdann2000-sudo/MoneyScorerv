/**
 * PARSER das estatísticas avançadas de time (nível Flashscore) — xG, xGOT,
 * finalizações na trave, passes no terço final, desarmes, interceptações,
 * defesas do goleiro e gols evitados.
 *
 * PURO: sem rede, sem banco, sem `next`. É a camada que o teste unitário exercita
 * (`statsAvancadas.test.cjs`) — os módulos que falam com as APIs (`espn.ts`,
 * `hub/sportmonks.ts`) chamam daqui e só cuidam de rede/cache.
 *
 * REGRA DE OURO: métrica ausente na resposta = `null`, NUNCA 0. Uma estatística
 * inventada contamina mercado, média e probabilidade. A UI escreve "Indisponível"
 * (ver CAPACIDADES em `perfilConfronto.ts`).
 *
 * O que as fontes REALMENTE publicam hoje (checado na API, não na memória):
 *
 *   • ESPN — `boxscore.teams[].statistics` (probe em eng.1/esp.1/ita.1/usa.1):
 *     não traz xG, xGOT, trave, terço final nem gols evitados. Traz desarmes
 *     (`totalTackles`), interceptações (`interceptions`) e defesas (`saves`).
 *     Os nomes alternativos abaixo existem para o dia em que a ESPN publicar:
 *     se o nome não aparecer, o campo fica `null` — nenhum alias "chuta" valor.
 *
 *   • Sportmonks (`/fixtures/{id}?include=statistics.type`) — `statistics[]` com
 *     `{ location, participant_id, type_id, data.value, type.name }`. O mapeamento
 *     é por NOME (`type.name` / `developer_name` / `code`), nunca por `type_id`
 *     chutado: id errado = dado errado, e este plano nem devolve os tipos
 *     avançados (14/11/2026: Corners, Ball Possession, Goals, Cards, Dribbles).
 */

/** Métricas avançadas de UM time numa partida. `null` = a fonte não publicou. */
export type TimeAvancado = {
  /** xG — gols esperados do time. */
  xg: number | null;
  /** xGOT — xG no alvo (chutes que foram no gol). */
  xgOt: number | null;
  /** Finalizações na trave / madeira. */
  finalizacoesNaTrave: number | null;
  /** Passes no terço final do campo. */
  passesTercoFinal: number | null;
  /** Desarmes (tackles). */
  desarmes: number | null;
  /** Interceptações. */
  interceptacoes: number | null;
  /** Defesas do goleiro. */
  defesas: number | null;
  /** Gols evitados pelo goleiro (goals prevented). */
  golsEvitados: number | null;
};

/** Time sem nenhuma métrica publicada. Reaproveitado para não repetir 8 nulos. */
export const AVANCADO_VAZIO: TimeAvancado = {
  xg: null,
  xgOt: null,
  finalizacoesNaTrave: null,
  passesTercoFinal: null,
  desarmes: null,
  interceptacoes: null,
  defesas: null,
  golsEvitados: null,
};

export type StatsAvancadas = { home: TimeAvancado; away: TimeAvancado };

/** Casa e visitante vazios — resposta de payload ausente/incompleto. */
export const AVANCADAS_VAZIAS: StatsAvancadas = { home: { ...AVANCADO_VAZIO }, away: { ...AVANCADO_VAZIO } };

/** Ordem canônica das métricas (útil para iterar na UI e nos testes). */
export const METRICAS_AVANCADAS: readonly (keyof TimeAvancado)[] = [
  "xg",
  "xgOt",
  "finalizacoesNaTrave",
  "passesTercoFinal",
  "desarmes",
  "interceptacoes",
  "defesas",
  "golsEvitados",
];

/* ============================== utilidades ============================== */

/** "83" | 83 | "83%" → 83. Vazio, "-" e lixo → null (nunca 0). */
const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const n = Number(String(v).replace("%", "").replace(",", ".").trim());
  return Number.isFinite(n) ? n : null;
};

/** Nome de métrica normalizado: "Total Tackles" → "totaltackles". */
const chave = (v: unknown): string => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/* ================================= ESPN ================================= */

/**
 * Aliases por métrica — em ordem de preferência.
 *
 * O primeiro da lista é o nome que a ESPN usa HOJE quando publica a métrica
 * (ex.: `totalTackles`, `interceptions`, `saves`). Os demais cobrem variações de
 * payload de outras competições e nomes que a fonte pode passar a publicar. Se
 * nenhum aparecer, o campo é `null`.
 */
const ESPN_ALIASES: Record<keyof TimeAvancado, string[]> = {
  xg: ["expectedgoals", "xg", "xgfor"],
  xgOt: ["expectedgoalsontarget", "xgontarget", "xgot", "expectedgoalsontargetxg"],
  finalizacoesNaTrave: ["hitwoodwork", "shotsonthewoodwork", "woodwork", "shotsoffpost", "shotshitpost"],
  passesTercoFinal: ["totalfinalthirdpasses", "finalthirdpasses", "passesfinalthird"],
  desarmes: ["totaltackles", "tackles", "effectivetackles"],
  interceptacoes: ["interceptions"],
  defesas: ["saves", "goalkeepersaves"],
  golsEvitados: ["goalsprevented", "goalspreventedper90", "savesaboveexpected"],
};

/** Lê as métricas de um time do `boxscore` da ESPN (todas as estatísticas do time). */
function lerTimeEspn(time: any): TimeAvancado {
  const mapa = new Map<string, number | null>();
  for (const s of Array.isArray(time?.statistics) ? time.statistics : []) {
    const k = chave(s?.name);
    if (!k) continue;
    mapa.set(k, num(s?.displayValue ?? s?.value));
  }
  const pegar = (metricas: keyof TimeAvancado): number | null => {
    for (const alias of ESPN_ALIASES[metricas]) {
      const v = mapa.get(chave(alias));
      if (v != null) return v;
    }
    return null;
  };
  return {
    xg: pegar("xg"),
    xgOt: pegar("xgOt"),
    finalizacoesNaTrave: pegar("finalizacoesNaTrave"),
    passesTercoFinal: pegar("passesTercoFinal"),
    desarmes: pegar("desarmes"),
    interceptacoes: pegar("interceptacoes"),
    defesas: pegar("defesas"),
    golsEvitados: pegar("golsEvitados"),
  };
}

/**
 * Estatísticas avançadas de um resumo (`summary`) da ESPN.
 *
 * `homeId` é o id do time da casa NA PARTIDA (o mesmo que `normEvents`/`normStats`
 * recebem). Time sem boxscore (jogo não começou, liga sem estatística) devolve
 * os 8 campos nulos do lado correspondente.
 */
export function statsAvancadasEspn(sm: any, homeId: string): StatsAvancadas {
  const times: any[] = Array.isArray(sm?.boxscore?.teams) ? sm.boxscore.teams : [];
  const casa = times.find((t) => String(t?.team?.id ?? t?.id ?? "") === String(homeId)) ?? times[0];
  const fora = times.find((t) => t !== casa) ?? times[1];
  return {
    home: casa ? lerTimeEspn(casa) : { ...AVANCADO_VAZIO },
    away: fora ? lerTimeEspn(fora) : { ...AVANCADO_VAZIO },
  };
}

/* ============================== Sportmonks ============================== */

/** Linha crua de `fixture.statistics` do Sportmonks (include `statistics.type`). */
export type SmStatLinha = {
  type_id?: number | string | null;
  participant_id?: number | string | null;
  team_id?: number | string | null;
  /** "home" | "away" — vem no payload e é a chave mais confiável do lado. */
  location?: string | null;
  value?: number | string | null;
  data?: { value?: number | string | null } | null;
  type?: { name?: string | null; developer_name?: string | null; code?: string | null } | null;
};

/**
 * Aliases do Sportmonks. Mapear por NOME (`type.name`) e não por `type_id`:
 * os ids documentados no repo antigo não conferem com o payload real (no probe,
 * 52 = Goals e 84 = Yellowcards), e chutar id aqui produz estatística errada.
 */
const SM_ALIASES: Record<keyof TimeAvancado, string[]> = {
  xg: ["expectedgoals", "xg"],
  xgOt: ["expectedgoalsontarget", "xgontarget", "xgot"],
  finalizacoesNaTrave: ["shotsoffthepost", "shotsoffpost", "hitwoodwork", "woodwork", "shotswoodwork"],
  passesTercoFinal: ["passesinfinalthird", "finalthirdpasses", "totalfinalthirdpasses"],
  desarmes: ["tackles", "totaltackles"],
  interceptacoes: ["interceptions"],
  defesas: ["saves", "goalkeepersaves"],
  golsEvitados: ["goalsprevented", "goalspreventedbygoalkeeper"],
};

/** Nome da métrica em qualquer um dos campos de texto do `type`. */
const nomesSm = (t: SmStatLinha["type"]): string[] =>
  [t?.name, t?.developer_name, t?.code].filter((n): n is string => typeof n === "string" && n.length > 0).map(chave);

/**
 * Estatísticas avançadas de um fixture do Sportmonks.
 *
 * O lado vem de `location` quando existe; senão do `participant_id`/`team_id`
 * contra `casaId`/`foraId`. Linha que não se encaixa em nenhum dos dois é
 * IGNORADA (não é atribuída a um lado por chute).
 */
export function statsAvancadasSportmonks(
  linhas: SmStatLinha[],
  params: { casaId?: number | string | null; foraId?: number | string | null } = {},
): StatsAvancadas {
  const out: StatsAvancadas = { home: { ...AVANCADO_VAZIO }, away: { ...AVANCADO_VAZIO } };
  const casa = params.casaId == null ? null : String(params.casaId);
  const fora = params.foraId == null ? null : String(params.foraId);

  for (const l of Array.isArray(linhas) ? linhas : []) {
    const loc = String(l?.location ?? "").toLowerCase();
    let lado: "home" | "away" | null =
      loc === "home" || loc === "1" ? "home" : loc === "away" || loc === "2" ? "away" : null;
    if (!lado) {
      const pid = String(l?.participant_id ?? l?.team_id ?? "");
      if (casa && pid === casa) lado = "home";
      else if (fora && pid === fora) lado = "away";
    }
    if (!lado) continue;

    const valor = num(l?.data?.value ?? l?.value);
    const nomes = nomesSm(l?.type);
    if (!nomes.length) continue;

    for (const metrica of METRICAS_AVANCADAS) {
      if (out[lado][metrica] != null) continue;
      if (SM_ALIASES[metrica].some((a) => nomes.includes(chave(a)))) out[lado][metrica] = valor;
    }
  }
  return out;
}
