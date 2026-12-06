/**
 * Mapeamento das TEAM STATISTICS do Sportmonks → campos do histórico (`HistGame`).
 *
 * O histórico do app é montado sobretudo pela ESPN (`getTeamHistory` em
 * `espn.ts`). A ESPN publica desarmes (`totalTackles`) em algumas ligas, mas NÃO
 * publica saques de linha; para esse buraco o Sportmonks é a fonte, quando houver
 * um fixture carregado.
 *
 * BUSCA POR NOME, NUNCA POR `type_id`
 * ---------------------------------------------------------------------------
 * Até esta revisão o mapeamento usava ids numéricos (78 desarmes, 60
 * throw-ins). Um probe na API real (`/fixtures/date/{dia}?include=
 * statistics.type`) mostrou que os ids em circulação NÃO conferem — no payload
 * de hoje `52` é *Goals* e `84` é *Yellowcards*. Id chutado = estatística
 * trocada, então o nome (`type.name` / `developer_name` / `code`, que vêm com o
 * include `statistics.type`) é a única chave aceita aqui.
 *
 * Desarmes NÃO são remapeados neste arquivo: quem os lê é
 * `lib/statsAvancadas.ts` (`statsAvancadasSportmonks`), que já carrega a mesma
 * lista de nomes. Duas tabelas de alias para a mesma métrica dariam dois números
 * na mesma tela.
 *
 * Regra de ouro: tipo ausente na resposta = `null` (nunca 0 inventado). Se o
 * payload não trouxer esses tipos, o motor `screener` simplesmente não publica
 * o mercado — a UI mostra "sem dados".
 *
 * PURO: sem rede, sem banco. Recebe as linhas já carregadas e devolve os números.
 */

import { statsAvancadasSportmonks, type SmStatLinha } from "../statsAvancadas";

/** Nomes aceitos para cada métrica de time do Sportmonks (comparados normalizados). */
export const SM_TIME_STAT_NOMES = {
  /** Arremessos laterais / saques de linha. */
  throwIns: ["throwins", "throwin", "throwins", "throws"],
} as const;

/** Linha crua de `fixture.statistics` (include `statistics.type`). */
export type SmStatRow = SmStatLinha;

const num = (v: number | string | null | undefined): number | null => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/** Nome normalizado: "Throw-ins" → "throwins". */
const chave = (v: unknown): string => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Nomes de um `type` do Sportmonks, já normalizados. */
const nomesDa = (t: SmStatLinha["type"]): string[] =>
  [t?.name, t?.developer_name, t?.code]
    .filter((n): n is string => typeof n === "string" && n.length > 0)
    .map(chave);

/** Lado da linha: `location` primeiro; senão o id do time/participante. */
function ladoDaLinha(
  r: SmStatLinha,
  casaId: number | string | null | undefined,
  foraId: number | string | null | undefined,
): "home" | "away" | null {
  const loc = chave(r?.location);
  if (loc === "home" || loc === "1") return "home";
  if (loc === "away" || loc === "2") return "away";
  const pid = String(r?.participant_id ?? r?.team_id ?? "");
  if (casaId != null && pid === String(casaId)) return "home";
  if (foraId != null && pid === String(foraId)) return "away";
  return null;
}

/** Valor de uma métrica (por NOME) de UM lado do jogo. `null` quando ausente. */
export function valorStatTimeSm(
  rows: SmStatRow[],
  metrica: keyof typeof SM_TIME_STAT_NOMES,
  lado: "home" | "away",
  params: { casaId?: number | string | null; foraId?: number | string | null } = {},
): number | null {
  if (!Array.isArray(rows)) return null;
  const aceitos = SM_TIME_STAT_NOMES[metrica].map(chave);
  for (const r of rows) {
    if (!nomesDa(r?.type).some((n) => aceitos.includes(n))) continue;
    if (ladoDaLinha(r, params.casaId, params.foraId) !== lado) continue;
    const v = num(r?.data?.value ?? r?.value);
    if (v != null) return v;
  }
  return null;
}

/**
 * Extrai os 4 campos de histórico (time × adversário) para desarmes e saques.
 * Qualquer tipo ausente vira `null` — nunca zero.
 */
export function statsTimeSm(
  rows: SmStatRow[],
  params: { casaId: number | string | null; foraId: number | string | null },
): { tackles: number | null; oppTackles: number | null; throwIns: number | null; oppThrowIns: number | null } {
  /* Desarmes: mesma leitura do Raio-X avançado, uma implementação só. */
  const avanc = statsAvancadasSportmonks(rows, params);
  return {
    tackles: avanc.home.desarmes,
    oppTackles: avanc.away.desarmes,
    throwIns: valorStatTimeSm(rows, "throwIns", "home", params),
    oppThrowIns: valorStatTimeSm(rows, "throwIns", "away", params),
  };
}
