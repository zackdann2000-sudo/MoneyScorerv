/**
 * ESTADO REAL DO JOGO — o que decide o rótulo "preview / ao vivo / final".
 *
 * ============================ POR QUE ESTE ARQUIVO EXISTE ====================
 * `hub_analysis.analysis_type` é gravado no momento em que o sync gera a
 * análise ("Preview" no dia do jogo) e NUNCA é reescrito depois. A Pré-Live lia
 * esse campo para escrever o rodapé do card "Fatores de xG", então um jogo já
 * encerrado continuava anunciado como "preview · 04/12/2026" — o bug que este
 * módulo fecha.
 *
 * A verdade sobre o andamento está em `hub_fixture.live_state`, e o relógio
 * desempanturra o caso em que a linha do cache ficou parada em "NS" (jogo que
 * começou e o sync não voltou). Nada aqui fala com rede ou banco: é PURO, para
 * poder rodar na suíte unitária.
 */

export type EstadoJogo = "pre" | "ao-vivo" | "encerrado";

/** 3h cobrem prorrogação e pênaltis: depois disso o jogo acabou, com ou sem sync. */
export const HORAS_ATE_ENCERRAR = 3;

/** Estados da Sportmonks/ESPN que significam jogo terminado. */
const ENCERRADO = new Set(["FT", "AET", "FT_PEN", "PEN", "AP", "AWARDED", "FINISHED", "POST-GAME"]);

/** Estados de jogo em andamento. */
const EM_ANDAMENTO = new Set([
  "INPLAY_1ST_HALF",
  "INPLAY_2ND_HALF",
  "INPLAY_EXTRA_TIME",
  "INPLAY_PENALTIES",
  "HT",
  "BREAK",
  "LIVE",
  "IN",
]);

/** Estados sem jogo acontecendo — não viram "preview" por decisão nossa. */
const FORA_DE_CAMPO = new Set([
  "POSTPONED",
  "CANCELLED",
  "CANC",
  "DELAYED",
  "SUSPENDED",
  "ABANDONED",
  "INTERRUPTED",
  "TBD",
]);

/**
 * Estado do jogo a partir do `live_state` e do horário de início.
 *
 * `null` = não dá para afirmar (jogo adiado, data ausente). Quem chama cai no
 * rótulo gravado, que é o dado mais honesto que existe para esse caso.
 */
export function estadoDoJogo(
  liveState: string | null | undefined,
  inicio: Date | string | null | undefined,
  agora: number = Date.now(),
): EstadoJogo | null {
  const s = String(liveState ?? "").toUpperCase().trim();

  if (ENCERRADO.has(s)) return "encerrado";
  if (EM_ANDAMENTO.has(s)) return "ao-vivo";
  if (FORA_DE_CAMPO.has(s)) return null;

  const t = inicio ? new Date(inicio).getTime() : NaN;
  if (!Number.isFinite(t)) return null;
  if (t > agora) return "pre";
  if (agora - t > HORAS_ATE_ENCERRAR * 3600000) return "encerrado";
  /* Já começou e ainda não estourou a janela: o cache ficou parado em "NS". */
  return "ao-vivo";
}
