import { getAllMatches, type HistGame, type Match } from "@/lib/espn";
import { isMainLeague, isMainLeagueCode } from "@/lib/mainLeagues";
import { scanLiveAlertaSafe } from "@/lib/alertScan";
import { hubLinhasPorEspnIds, type HubLinhaLista } from "@/lib/hub/queries";
import { resolveSelection, resultadoPublico } from "@/lib/hub/resolver";
import { frequenciaDoPick, type FrequenciaSelo } from "@/lib/frequencia";
import { lerHistoricosEmLote } from "@/lib/tendenciasFonte";
import { danielTipsScore } from "@/lib/danielTipsScore";

/* =============================================================================
   UM DIA DA GRADE — fonte única da lista de jogos.

   Antes esta lógica vivia dentro do route handler `/api/matches`. Para o SSR
   entregar o MESMO payload que o cliente busca depois, ela saiu para cá: a
   página (`/jogos`, server component) e a rota chamam esta função. Duas cópias
   do pipeline voltariam a criar números divergentes entre o HTML e o JSON — o
   mesmo pecado do `attachStrategies`, só que mais difícil de ver.
   ========================================================================== */

/**
 * BADGE DE OPORTUNIDADE da lista — a Top 1 do Daniel Tips Score daquele jogo.
 *
 * O número é o mesmo motor do card do detalhe (`lib/danielTipsScore`), rodando
 * sobre o histórico que o cache por liga já trouxe. Nenhuma chamada nova de
 * fornecedor: quem não tem 5 jogos em cache simplesmente não ganha badge.
 */
export type InsightDoJogo = {
  /** "Over 8.5 escanteios" / "Gols na partida" — já legível. */
  rotulo: string;
  linha: number;
  /** 0..100. */
  pct: number;
  acertos: number;
  amostra: number;
  escopo: "casa" | "fora" | "jogo";
};

/** Partida da grade + o snapshot do hub (probabilidade, melhor odd, EV). */
export type PartidaDaLista = Match & {
  hub: (HubLinhaLista & { frequencia?: FrequenciaSelo | null }) | null;
  /** Top 1 do Daniel Tips Score. `null` = sem base para publicar. */
  insight?: InsightDoJogo | null;
};

export type CoberturaHub = {
  jogos: number;
  comAnalise: number;
  comOdd: number;
  /** Quantos jogos saíram com selo de frequência histórica ("9/10 vence"). */
  comFrequencia: number;
  /** Quantos jogos saíram com badge de oportunidade (Top 1 do Daniel Tips). */
  comInsight: number;
  green: number;
  red: number;
};

export type DiaDaLista = {
  date: string;
  now: number;
  count: number;
  live: number;
  finished: number;
  matches: PartidaDaLista[];
  source: string;
  hubCobertura: CoberturaHub;
  degradado?: boolean;
  falhas?: string[];
  error?: string;
};

/** YYYYMMDD do dia anterior (a ESPN agrupa por dia UTC). */
export function diaAnterior(dia: string): string {
  const d = new Date(`${dia.slice(0, 4)}-${dia.slice(4, 6)}-${dia.slice(6, 8)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** Data do calendário de Brasília (YYYY-MM-DD) de um horário ISO. */
function diaSP(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
  } catch {
    return "";
  }
}

/**
 * Completa o desfecho de um jogo ENCERRADO que o cron ainda não liquidou.
 *
 * O selo GREN/RED da lista não pode depender de o `settle` ter rodado: se há
 * pick e placar final, o mesmo regulamento puro do `settle.ts` (`hub/resolver`,
 * um só lugar) decide. Regra de honestidade: `void` explícito do hub NUNCA é
 * reescrito (anulada não é acerto nem erro), e jogo em aberto não recebe selo.
 */
function completarResultado(m: Match, hub: HubLinhaLista): HubLinhaLista["resultado"] {
  if (!hub.pick || hub.resultado !== null) return hub.resultado;
  if (!m.finished) return null;
  const casa = m.home.score;
  const fora = m.away.score;
  if (casa == null || fora == null) return null;
  const out = resultadoPublico(resolveSelection(hub.pick.mercado, hub.pick.selecao, casa, fora));
  return out === "void" ? null : out;
}

/**
 * Anexa à grade os sinais que dependem do HISTÓRICO dos times, lendo uma única
 * vez o cache por liga:
 *
 *   1. selo "9/10" do pick (`frequenciaDoPick`);
 *   2. badge de oportunidade — a Top 1 do Daniel Tips Score do jogo.
 *
 * Custo: UMA query de cache por LIGA presente no dia (`lerHistoricosEmLote`),
 * nunca uma por jogo e nunca uma chamada a fornecedor. Time sem histórico no
 * cache fica sem selo e sem badge — o card continua como é hoje.
 *
 * De quem é o histórico: do visitante quando o pick é dele (`Away`); do mandante
 * em todo o resto (totais do jogo, ambas marcam, dupla chance, empate). O badge,
 * que é do jogo, usa os DOIS lados e exige 5 jogos de cada (regra do motor).
 */
async function anexarSinaisDosTimes(matches: PartidaDaLista[]): Promise<PartidaDaLista[]> {
  const porLiga = new Map<string, string[]>();
  for (const m of matches) {
    const lista = porLiga.get(m.league) ?? [];
    lista.push(m.home.id, m.away.id);
    porLiga.set(m.league, lista);
  }
  if (!porLiga.size) return matches;

  const cache = new Map<string, Map<string, HistGame[]>>();
  await Promise.all(
    [...porLiga].map(async ([liga, ids]) => {
      cache.set(liga, await lerHistoricosEmLote(liga, ids));
    }),
  );

  return matches.map((m) => {
    const daLiga = cache.get(m.league);
    const jogosCasa = daLiga?.get(m.home.id) ?? [];
    const jogosFora = daLiga?.get(m.away.id) ?? [];

    /* Badge: o MESMO motor do card do detalhe, sem odd e sem EV — só a
       frequência observada. Sem 5 jogos dos dois lados, `top` vem `null` e o
       badge não aparece (nada é inventado). */
    const top = danielTipsScore({ casa: jogosCasa, fora: jogosFora }).top;
    const insight: InsightDoJogo | null = top
      ? {
          rotulo: top.rotulo,
          linha: top.linha,
          pct: top.pct,
          acertos: top.acertos,
          amostra: top.amostra,
          escopo: top.escopo,
        }
      : null;

    const pick = m.hub?.pick;
    if (!pick || !m.hub) return { ...m, insight };
    const lado: "casa" | "fora" = pick.selecao === "Away" ? "fora" : "casa";
    const jogos = lado === "fora" ? jogosFora : jogosCasa;
    const selo = frequenciaDoPick(jogos, pick.mercado, pick.selecao);
    return {
      ...m,
      insight,
      hub: selo ? { ...m.hub, frequencia: { ...selo, lado } } : m.hub,
    };
  });
}

/**
 * Monta a grade de um dia (YYYYMMDD).
 *
 * `alertar` existe para o SSR: a página não deve disparar varredura de alerta
 * (push) — quem faz isso é a rota, que é chamada pelo polling do cliente.
 */
export async function carregarDia(
  diaBruto: string,
  opts: { liveOnly?: boolean; leagues?: string[]; alertar?: boolean } = {},
): Promise<DiaDaLista> {
  const dia = String(diaBruto || "").replace(/\D/g, "").slice(0, 8);
  const leagues = opts.leagues?.filter(Boolean);
  const liveOnly = Boolean(opts.liveOnly);

  /* A ESPN lista por dia UTC: um jogo das 21h de Brasília cai no dia seguinte.
     Para a partida não sumir quando termina, buscamos o dia pedido E o anterior
     e mantemos só os jogos cujo calendário de Brasília é o dia pedido. O filtro
     é por data — nunca por hora — então o jogo encerrado fica na lista com o
     placar final até a virada do dia. */
  const pedido = `${dia.slice(0, 4)}-${dia.slice(4, 6)}-${dia.slice(6, 8)}`;
  /* Falha de fonte x dia sem jogos: as duas viravam lista vazia e a tela dizia
     "nenhum jogo" mesmo com a ESPN fora (403/blip). Agora a falha é contada e
     sobe como `error`/`degradado` para o empty state dizer a verdade. */
  const falhas: string[] = [];
  const [doDia, doAnterior] = await Promise.all([
    getAllMatches(dia, leagues).catch((e) => {
      falhas.push(String(e?.message || e || "falha").slice(0, 120));
      return [] as Match[];
    }),
    getAllMatches(diaAnterior(dia), leagues).catch((e) => {
      falhas.push(String(e?.message || e || "falha").slice(0, 120));
      return [] as Match[];
    }),
  ]);

  const porId = new Map<string, Match>();
  for (const m of [...doDia, ...doAnterior]) {
    if (!porId.has(m.id) && diaSP(m.date) === pedido) porId.set(m.id, m);
  }
  const raw = [...porId.values()].sort((a, b) => a.date.localeCompare(b.date));

  /* LISTA FECHADA no catálogo (`mainLeagues`). A ESPN devolve 24 ligas — Bolívia,
     México, Chile, Colômbia, 2. Bundesliga, Liga Portugal... Nenhuma pode chegar
     à tela de Ligas nem ao feed de jogos. O casamento é por código ESPN
     ("eng.1") e, se o código for desconhecido, pelo nome + país. */
  const principais = raw.filter((m) => isMainLeagueCode("espn", m.league) || isMainLeague(m.leagueName, m.country));

  /* MOTOR ÚNICO: a grade vem da ESPN (id, escudo, estado, minuto), os números
     vêm do hub — as mesmas linhas de `hub_prediction` / `hub_value_bet` /
     `hub_opportunity` que a home e o detalhe leem. */
  const linhas = await hubLinhasPorEspnIds(principais.map((m) => m.id)).catch(
    () => new Map<string, HubLinhaLista>(),
  );
  const comHub: PartidaDaLista[] = principais.map((m) => {
    const hub = linhas.get(m.id) ?? null;
    return { ...m, hub: hub ? { ...hub, resultado: completarResultado(m, hub) } : null };
  });

  /* Selo "9/10" e badge de oportunidade: cache do histórico, uma query por
     liga. Falha de cache nunca derruba a lista — os jogos seguem sem selo. */
  const comSelo = await anexarSinaisDosTimes(comHub).catch(() => comHub);

  if (opts.alertar && (liveOnly || comSelo.some((m) => m.live))) scanLiveAlertaSafe();
  const matches = liveOnly ? comSelo.filter((m) => m.live) : comSelo;

  /* `error` só quando NADA veio e ao menos uma chamada falhou: assim o cliente
     não acusa erro num dia legitimamente sem jogos. */
  const semDados = matches.length === 0 && falhas.length > 0;
  const liquidados = comSelo.filter((m) => m.hub?.resultado === "green" || m.hub?.resultado === "red");

  return {
    date: dia,
    now: Date.now(),
    count: matches.length,
    live: matches.filter((m) => m.live).length,
    finished: matches.filter((m) => m.finished).length,
    matches,
    source: "ESPN + hub",
    /* Cobertura do motor: permite ver no devtools (e num painel) se o jogo do dia
       passou pelo `hub:sync` — sem isso, "sem análise" na tela é adivinhação. */
    hubCobertura: {
      jogos: comSelo.length,
      comAnalise: comSelo.filter((m) => m.hub?.pick).length,
      comOdd: comSelo.filter((m) => m.hub?.pick?.odd != null).length,
      comFrequencia: comSelo.filter((m) => m.hub?.frequencia).length,
      comInsight: comSelo.filter((m) => m.insight).length,
      green: liquidados.filter((m) => m.hub?.resultado === "green").length,
      red: liquidados.filter((m) => m.hub?.resultado === "red").length,
    },
    ...(falhas.length ? { degradado: true, falhas: falhas.slice(0, 2) } : {}),
    ...(semDados ? { error: "A fonte de dados (ESPN) não respondeu agora." } : {}),
  };
}
