/**
 * ESCANTEIOS RÁPIDOS — "vai sair escanteio cedo neste jogo?"
 *
 * ============================== VEREDITO DA AUDITORIA =========================
 * O produto pediu: "2+ escanteios nos primeiros 10 (ou 15) minutos".
 *
 * O que a fonte entrega hoje:
 *  - `espn.ts` / `getTeamHistory()` → só o TOTAL do jogo (`wonCorners` do
 *    boxscore). Nenhum minuto por escanteio.
 *  - `tendenciasFonte.ts` / `team_history_cache` → guarda `corners` e
 *    `oppCorners` do jogo inteiro. Também sem minuto.
 *  - O minuto existe, mas SÓ na narração ao vivo (`commentary`) de uma partida
 *    em andamento, que é lida por `momentum.ts` (`extrairLances`, tipo
 *    `"corner"`) na rota `/api/matches/[id]/momentum`. É por partida, não é
 *    histórico por time e a ESPN não guarda narração antiga de 20 jogos.
 *
 * Conclusão: rodar "2+ escanteios até o minuto 10" sobre os últimos 20 jogos
 * exigiria 1 request de commentary por jogo (40 por confronto) e a ESPN não
 * serve esse passado. Por isso o filtro publicado é a versão de 1º TEMPO,
 * apoiada em `match_halves_cache` (cron Bzzoiro), que já é lido por tipsRadar.
 *
 * `calcularEscanteiosRapidos` (por minuto) fica pronto e testado para quando
 * houver fonte de minuto por escanteio no histórico: basta passar `minutos`.
 *
 * Regra de integridade herdada do resto do app: `null` não vira `0`, jogo sem
 * dado sai do denominador, amostra curta não publica porcentagem.
 */

/** Amostra mínima para publicar porcentagem (abaixo disso → `porcentagem: null`). */
export const MIN_AMOSTRA_ESCANTEIOS = 5;

/** Cortes que o produto usa. */
export const MINUTO_CORTE_PADRAO = 10;
export const META_ESCANTEIOS_PADRAO = 2;

/**
 * Linha publicada do fallback: **Over 5.5** escanteios no 1º tempo, ou seja,
 * 6 ou mais no total do jogo até o intervalo. A meta guardada é o número de
 * escanteios (6); o rótulo "5.5" é a linha de mercado (ver `rotuloOver`).
 */
export const META_HT_PADRAO = 6;

/** `6` → `"Over 5.5"`. É a linha de mercado correspondente à meta de acertos. */
export function rotuloOver(meta: number): string {
  return `Over ${String(meta - 0.5).replace(".", ",")}`;
}

/**
 * Existe fonte de minuto por escanteio no histórico por time?
 * `false` hoje — é este booleano que a UI usa para rotular o card.
 */
export const HISTORICO_TEM_MINUTO = false;

/** Recorte mínimo de um jogo histórico. */
export type JogoEscanteios = {
  date: string;
  home: boolean;
  /** Minutos de cada escanteio do jogo (os dois times), quando houver. */
  minutos?: readonly number[] | null;
  /** Escanteios do time no 1º tempo (cache `match_halves_cache`). */
  htCorners?: number | null;
  /** Escanteios sofridos no 1º tempo. */
  htOppCorners?: number | null;
};

export type ResultadoEscanteios = {
  /** De onde o número saiu — deixa a UI dizer a verdade sobre a base. */
  via: "minuto" | "primeiro-tempo";
  /** Minuto de corte (só na via `"minuto"`). */
  minutoCorte: number | null;
  meta: number;
  acertos: number;
  /** Jogos com dado real (nunca inclui jogo sem estatística). */
  total: number;
  /** `null` quando `total < MIN_AMOSTRA_ESCANTEIOS`. */
  porcentagem: number | null;
  /** Média de escanteios na janela lida, 1 casa decimal. */
  media: number | null;
  /** Série cronológica (antigo → recente): 1 = bateu a meta. */
  serie: (0 | 1)[];
  /** Frase pronta para o card. */
  descricao: string;
};

type Base = Omit<ResultadoEscanteios, "via" | "minutoCorte" | "meta" | "descricao">;

const tem = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

function num(v: unknown): number | null {
  return tem(v) ? v : null;
}

function ordenarCronologico<T extends { date: string }>(jogos: readonly T[]): T[] {
  return [...jogos].sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

function fechar(
  serie: (0 | 1)[],
  valores: number[],
  frase: (acertos: number, total: number, pct: number | null, media: number | null) => string,
  via: "minuto" | "primeiro-tempo",
  minutoCorte: number | null,
  meta: number,
): ResultadoEscanteios {
  const total = serie.length;
  const acertos = serie.reduce<number>((s, v) => s + v, 0);
  const porcentagem =
    total >= MIN_AMOSTRA_ESCANTEIOS ? Math.round((acertos / total) * 100) : null;
  const media = valores.length
    ? +(valores.reduce((s, v) => s + v, 0) / valores.length).toFixed(1)
    : null;
  return {
    via,
    minutoCorte,
    meta,
    acertos,
    total,
    porcentagem,
    media,
    serie,
    descricao: frase(acertos, total, porcentagem, media),
  };
}

const VAZIO = (via: "minuto" | "primeiro-tempo", minutoCorte: number | null, meta: number) =>
  fechar([], [], () => "Sem jogos com dado de escanteios nesta janela.", via, minutoCorte, meta);

/**
 * FILTRO PEDIDO PELO PRODUTO — `metaEscanteios` escanteios até `minutoCorte`.
 *
 * Hoje não há fonte de minuto no histórico por time (ver veredito no topo):
 * jogos sem `minutos` são ignorados, e sem nenhum jogo com minuto o resultado
 * volta vazio (`total: 0`, `porcentagem: null`) — nunca um número inventado.
 *
 * @param minutoCorte   corte da janela, ex.: 10 ou 15
 * @param metaEscanteios quantos escanteios no total do jogo (os dois times)
 */
export function calcularEscanteiosRapidos(
  jogos: readonly JogoEscanteios[],
  minutoCorte: number = MINUTO_CORTE_PADRAO,
  metaEscanteios: number = META_ESCANTEIOS_PADRAO,
): ResultadoEscanteios {
  const corte =
    tem(minutoCorte) && minutoCorte > 0 ? Math.floor(minutoCorte) : MINUTO_CORTE_PADRAO;
  const meta = tem(metaEscanteios) && metaEscanteios > 0 ? metaEscanteios : META_ESCANTEIOS_PADRAO;

  const serie: (0 | 1)[] = [];
  const valores: number[] = [];

  for (const jogo of ordenarCronologico(jogos)) {
    if (!Array.isArray(jogo.minutos)) continue; // sem minuto = fora do denominador
    const validos = jogo.minutos.filter(tem);
    if (!validos.length) continue; // lista vazia também é ausência de dado
    const ate = validos.filter((m) => m > 0 && m <= corte).length;
    serie.push(ate >= meta ? 1 : 0);
    valores.push(ate);
  }

  if (!serie.length) return VAZIO("minuto", corte, meta);

  return fechar(
    serie,
    valores,
    (acertos, total, pct, media) =>
      `Nos últimos ${total} jogos com lance a lance, saíram ${meta}+ escanteios nos primeiros ${corte} minutos em ${acertos} (${pct ?? "—"}%)` +
      (media != null ? `, média de ${String(media).replace(".", ",")} no trecho.` : "."),
    "minuto",
    corte,
    meta,
  );
}

/**
 * FALLBACK PUBLICADO — `metaEscanteios` escanteios no 1º TEMPO (os dois times).
 *
 * Base: `match_halves_cache` (cron Bzzoiro), o mesmo cache que os mercados de
 * 1º tempo do Radar usam. Jogo sem cache fica de fora do denominador.
 */
export function calcularEscanteios1T(
  jogos: readonly JogoEscanteios[],
  metaEscanteios: number = META_HT_PADRAO,
): ResultadoEscanteios {
  const meta = tem(metaEscanteios) && metaEscanteios > 0 ? metaEscanteios : META_HT_PADRAO;
  const linha = rotuloOver(meta);

  const serie: (0 | 1)[] = [];
  const valores: number[] = [];

  for (const jogo of ordenarCronologico(jogos)) {
    const a = num(jogo.htCorners);
    const b = num(jogo.htOppCorners);
    if (a == null && b == null) continue; // nada publicado = fora do denominador
    const total1T = (a ?? 0) + (b ?? 0);
    serie.push(total1T >= meta ? 1 : 0);
    valores.push(total1T);
  }

  if (!serie.length) return VAZIO("primeiro-tempo", null, meta);

  return fechar(
    serie,
    valores,
    (acertos, total, pct, media) =>
      `Nos últimos ${total} jogos com dado de 1º tempo, a linha ${linha} escanteios antes do intervalo bateu em ${acertos} (${pct ?? "—"}%)` +
      (media != null ? `, média de ${String(media).replace(".", ",")} no 1ºT.` : "."),
    "primeiro-tempo",
    null,
    meta,
  );
}

/** `true` quando `resultado` bate o corte de credibilidade e pode virar filtro. */
export function escanteiosAprovados(
  resultado: ResultadoEscanteios | null | undefined,
  pctMinimo = 60,
): boolean {
  return resultado != null && resultado.porcentagem != null && resultado.porcentagem >= pctMinimo;
}
