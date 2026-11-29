/**
 * Mapeamento das TEAM STATISTICS do Sportmonks → campos do histórico (`HistGame`).
 *
 * O histórico do app é montado sobretudo pela ESPN (`getTeamHistory` em
 * `espn.ts`). A ESPN publica desarmes (`totalTackles`) em algumas ligas, mas NÃO
 * publica saques de linha. Para fechar esse buraco quando houver um provedor
 * Sportmonks de histórico, deixamos aqui o mapeamento dos *type ids* de
 * estatística de time do Sportmonks prontos:
 *
 *   • 78 = Desarmes (Tackles)          → tackles / oppTackles
 *   • 60 = Saques de linha (Throw-ins) → throwIns / oppThrowIns
 *
 * Regra de ouro: tipo ausente na resposta = `null` (nunca 0 inventado). Se o
 * payload não trouxer esses tipos, os campos ficam nulos e o motor `screener`
 * simplesmente não publica o mercado — a UI mostra "sem dados".
 *
 * PURO: sem rede, sem banco. Recebe as linhas já carregadas e devolve os números.
 */

/** IDs de estatística de time do Sportmonks que mapeamos para o histórico. */
export const SM_TIME_STAT = { tackles: 78, throwIns: 60 } as const;

/** Linha crua de `fixture.statistics` / `team statistics` do Sportmonks. */
export type SmStatRow = {
  type_id?: number | string | null;
  participant_id?: number | string | null;
  team_id?: number | string | null;
  value?: number | string | null;
};

const num = (v: number | string | null | undefined): number | null => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/**
 * Valor de um tipo de estatística para um participante/time.
 * Aceita `participant_id` ou `team_id` como identificador. `null` quando ausente.
 */
export function valorStatTimeSm(
  rows: SmStatRow[],
  typeId: number,
  timeId?: number | string | null,
): number | null {
  if (!Array.isArray(rows) || timeId == null) return null;
  const alvo = String(timeId);
  const row = rows.find(
    (r) =>
      Number(r.type_id) === typeId &&
      (String(r.participant_id) === alvo || String(r.team_id) === alvo),
  );
  return row ? num(row.value) : null;
}

/**
 * Extrai os 4 campos de histórico (time × adversário) para desarmes e saques.
 * Qualquer tipo ausente vira `null` — nunca zero.
 */
export function statsTimeSm(
  rows: SmStatRow[],
  params: { casaId: number | string | null; foraId: number | string | null },
): { tackles: number | null; oppTackles: number | null; throwIns: number | null; oppThrowIns: number | null } {
  return {
    tackles: valorStatTimeSm(rows, SM_TIME_STAT.tackles, params.casaId),
    oppTackles: valorStatTimeSm(rows, SM_TIME_STAT.tackles, params.foraId),
    throwIns: valorStatTimeSm(rows, SM_TIME_STAT.throwIns, params.casaId),
    oppThrowIns: valorStatTimeSm(rows, SM_TIME_STAT.throwIns, params.foraId),
  };
}
