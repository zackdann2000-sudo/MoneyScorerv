import { NextRequest, NextResponse } from "next/server";
import { getAllMatches, todayYmd, type Match } from "@/lib/espn";
import { isMainLeague, isMainLeagueCode } from "@/lib/mainLeagues";
import { scanLiveAlertaSafe } from "@/lib/alertScan";
import { hubLinhasPorEspnIds, type HubLinhaLista } from "@/lib/hub/queries";
import { resolveSelection, resultadoPublico } from "@/lib/hub/resolver";

export const dynamic = "force-dynamic";

/** YYYYMMDD do dia anterior (a ESPN agrupa por dia UTC). */
function diaAnterior(dia: string): string {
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

/** Partida da grade + o snapshot do hub (probabilidade, melhor odd, EV). */
export type PartidaDaLista = Match & { hub: HubLinhaLista | null };

/**
 * Completa o desfecho de um jogo ENCERRADO que o cron ainda não liquidou.
 *
 * O selo GREN/RED da lista não pode depender de o `settle` ter rodado: se há
 * pick e placar final, o mesmo regulamento puro do `settle.ts`
 * (`hub/resolver`, um só lugar) decide. Regra de honestidade: `void` explícito
 * do hub NUNCA é reescrito (anulada não é acerto nem erro), e jogo em aberto
 * não recebe selo de resultado.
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

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const dia = (sp.get("date") || todayYmd()).replace(/\D/g, "").slice(0, 8);
  const leagues = sp.get("leagues")?.split(",").filter(Boolean);
  const liveOnly = sp.get("live") === "1";

  /* A ESPN lista por dia UTC: um jogo das 21h de Brasília cai no dia seguinte.
     Para a partida não sumir quando termina, buscamos o dia pedido E o anterior
     e mantemos só os jogos cujo calendário de Brasília é o dia pedido. O filtro
     é por data — nunca por hora — então o jogo encerrado fica na lista com o
     placar final até a virada do dia. */
  const pedido = `${dia.slice(0, 4)}-${dia.slice(4, 6)}-${dia.slice(6, 8)}`;
  /* Falha de fonte x dia sem jogos: antes as duas viram lista vazia e a tela
     dizia "nenhum jogo" mesmo quando a ESPN estava fora (403/blip). Agora a
     falha é contada e sobe como `error`/`degradado` para o empty state poder
     dizer a verdade. */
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
  const raw = [...porId.values()].sort(
    (a, b) => a.date.localeCompare(b.date),
  );

  /* LISTA FECHADA no catálogo (`mainLeagues`). A ESPN devolve 24 ligas — Bolívia, México, Chile,
     Colômbia, 2. Bundesliga, Liga Portugal... Nenhuma pode chegar à tela de Ligas nem ao feed de
     jogos. O casamento é por código ESPN ("eng.1") e, se o código for desconhecido, pelo nome +
     país (fonte que só dá nome). */
  const principais = raw.filter(
    (m) => isMainLeagueCode("espn", m.league) || isMainLeague(m.leagueName, m.country),
  );

  /* ---------------------------------------------------------------
   * MOTOR ÚNICO: a grade continua vindo da ESPN (é ela que dá id, escudo,
     estado e minuto), mas os NÚMEROS vêm do hub — as mesmas linhas de
     `hub_prediction` / `hub_value_bet` / `hub_bookmaker_odd` que a home
     (`hubGames`) e o detalhe leem.
     Antes daqui saía `attachStrategies` (pick da tabela da liga), o que criava
     a "duas verdades": a home dizia 61% e a lista dizia TRUST 5,4 para o mesmo
     jogo. O heurístico de tabela não alimenta mais a lista.
   * ------------------------------------------------------------- */
  const linhas = await hubLinhasPorEspnIds(principais.map((m) => m.id)).catch(
    () => new Map<string, HubLinhaLista>(),
  );
  const comHub: PartidaDaLista[] = principais.map((m) => {
    const hub = linhas.get(m.id) ?? null;
    return { ...m, hub: hub ? { ...hub, resultado: completarResultado(m, hub) } : null };
  });

  if (liveOnly || comHub.some((m) => m.live)) scanLiveAlertaSafe();
  const matches = liveOnly ? comHub.filter((m) => m.live) : comHub;

  /* `error` só quando NADA veio e ao menos uma chamada falhou: assim o cliente
     não acusa erro num dia legitimamente sem jogos. */
  const semDados = matches.length === 0 && falhas.length > 0;
  const comAnalise = comHub.filter((m) => m.hub?.pick).length;
  const comOdd = comHub.filter((m) => m.hub?.pick?.odd != null).length;
  const liquidados = comHub.filter((m) => m.hub?.resultado === "green" || m.hub?.resultado === "red");

  return NextResponse.json({
    date: dia, now: Date.now(), count: matches.length, live: matches.filter((m) => m.live).length,
    finished: matches.filter((m) => m.finished).length,
    matches, source: "ESPN + hub",
    /* Cobertura do motor: permite ver no devtools (e num painel) se o jogo do
       dia passou pelo `hub:sync` — sem isso, "sem análise" na tela é adivinhação. */
    hubCobertura: {
      jogos: comHub.length,
      comAnalise,
      comOdd,
      green: liquidados.filter((m) => m.hub?.resultado === "green").length,
      red: liquidados.filter((m) => m.hub?.resultado === "red").length,
    },
    ...(falhas.length ? { degradado: true, falhas: falhas.slice(0, 2) } : {}),
    ...(semDados ? { error: "A fonte de dados (ESPN) não respondeu agora." } : {}),
  });
}
