/**
 * Value Bet / Oportunidades de Valor — motor analítico (orquestração de I/O).
 *
 * Cruza a probabilidade REAL do evento (Poisson/Dixon-Coles + forma recente
 * ponderada dos últimos 10 jogos + ajuste H2H) com a probabilidade IMPLÍCITA
 * da odd de mercado (1/odd). Quando o modelo enxerga mais chance do que a odd
 * paga, existe valor esperado positivo — a "oportunidade de valor".
 *
 * A DECISÃO (filtros de prob/odd/edge) fica em `valueBet.ts` (puro, sem rede).
 * Aqui só buscamos os dados reais (ESPN + H2H + odds de mercado via
 * API-Football/ESPN) e chamamos o núcleo.
 */
import {
  getAllMatches,
  getTeamHistory,
  getSummaryRaw,
  normH2H,
  leagueInfo,
  type Match,
} from "@/lib/espn";
import { runModel, type Analysis } from "@/lib/model";
import { vereditar, type Veredito } from "@/lib/vereditoEngine";
import { forcasDosJogos, getForcasDaLiga } from "@/lib/forcaAdversarioDados";
import { ancorasPinnaclePorEspnId, oddsDoValueBet, type AncoraMapa } from "@/lib/oddsPinnacle";
import { desfalquesPorEspnId, escalacaoDoJogoPorEspnId } from "@/lib/hub/queries";
import { db } from "@/db";
import { valueBetHistory } from "@/db/schema";
import { and, eq, isNotNull } from "drizzle-orm";
import { montarPainelCamadas, type PainelCamadas } from "@/lib/camadas";
import { filtroLigasPrincipais } from "@/lib/mainLeagues";
import { getXgOficial, getXgOficialCache } from "@/lib/xgOfficial";
import { paraMotor, parametrosDaLigaEspn } from "@/lib/parametrosLigaDados";
import {
  avaliarOportunidades,
  calcularKelly,
  stakeSugerida,
  MIN_PROB,
  ODD_MIN,
  ODD_MAX,
  KELLY_CAP,
  type Confianca,
  type MercadoValor,
  type MetaJogo,
  type ModelProbs,
  type OddsMercado,
  type OportunidadeValor,
} from "@/lib/valueBet";
import type { XgFonte } from "./xgCascade";

// Reexporta o núcleo puro para quem já importa daqui.
export { avaliarOportunidades, calcularKelly, stakeSugerida, MIN_PROB, ODD_MIN, ODD_MAX, KELLY_CAP };
export type { Confianca, MercadoValor, MetaJogo, ModelProbs, OddsMercado, OportunidadeValor };

export type AnaliseJogo = MetaJogo & {
  probs: ModelProbs;
  lambdaHome: number;
  lambdaAway: number;
  /** xG médio por time usado no λ (null sem xG) + cobertura da janela. */
  xgHome: number | null;
  xgAway: number | null;
  xgCoverage: number;
  /** Origem do xG usado no blend: oficial (API-Football) ou estimado (ESPN). */
  xgFonte: XgFonte | null;
  /** Mercados extras (cartões/escanteios) calculados pelo modelo. */
  extras: Analysis["extras"];
  topScores: Analysis["topScores"];
  confianca: Confianca;
  /** Estatísticas por time (médias de gols/cartões/escanteios) — base do filtro
   *  "os dois times sustentam a linha" usado em `lib/destaques`. */
  rates: Analysis["rates"];
  h2hAjuste: Analysis["h2hAjuste"];
  /** Fator Fadiga aplicado ao λ (descanso < 4 dias) — congelado no motivo do pick. */
  fadiga: Analysis["fadiga"];
  /** Impacto da escalação no λ (artilheiro/goleiro fora) — congelado no motivo. */
  ausencias: Analysis["ausencias"];
  /** Confrontos diretos reais (placar) usados pelo motor H2H. */
  h2h: { golsCasa: number; golsFora: number; data?: string }[];
  /** Veredito estatístico (forma 70% × H2H 30%) — null sem base. */
  veredito: Veredito | null;
  /**
   * As cinco camadas independentes (Poisson base, Dixon-Coles, só-xG, só-forma,
   * mercado) e o consenso da média entre as disponíveis. Calculado aqui porque
   * este é o único ponto que tem, ao mesmo tempo, o histórico cru dos dois
   * times, as odds da Pinnacle e o resultado do motor oficial. Puro: a conta
   * toda mora em `lib/camadas.ts`.
   */
  camadas: PainelCamadas;
  odds: OddsMercado | null;
  fonteOdd: string;
  oportunidades: OportunidadeValor[];
};

export type OportunidadesResult = {
  geradoEm: string;
  fonte: string;
  analisados: AnaliseJogo[];
  oportunidades: OportunidadeValor[];
};

export type OportunidadesOpts = {
  date?: string;
  minProb?: number;
  oddMin?: number;
  oddMax?: number;
  limit?: number;
  maxMatches?: number;
  principais?: boolean;
  usarApiFootball?: boolean;
  /** Quantos jogos (top por valor) podem gastar chamada real de xG na API-Football. */
  maxXgApi?: number;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

function hojeSP(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}
function horaSP(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}

/**
 * Odd de ABERTURA da Pinnacle por mercado, lida do ledger de picks.
 *
 * `value_bet_history.odd_abertura` é gravada no instante em que o pick nasce e
 * nunca é sobrescrita (`onConflictDoNothing`). É, portanto, a única memória de
 * linha de abertura que existe — o Hub guarda só a cotação atual.
 *
 * Devolve `null` (não `{}`) quando o jogo nunca foi registrado: assim o motor
 * sabe que não há leitura de movimento, em vez de ver um mapa vazio.
 * Falha de banco aqui não derruba a análise: o TRUST segue sem desconto.
 */
async function aberturasDoLedger(matchId: string): Promise<Partial<Record<MercadoValor, number | null>> | null> {
  if (!matchId) return null;
  try {
    const rows = await db
      .select({ mercado: valueBetHistory.mercado, abertura: valueBetHistory.oddAbertura })
      .from(valueBetHistory)
      .where(and(eq(valueBetHistory.matchId, matchId), isNotNull(valueBetHistory.oddAbertura)));
    if (!rows.length) return null;
    const mapa: Partial<Record<MercadoValor, number | null>> = {};
    for (const r of rows) {
      /* Fica a abertura MAIS ANTIGA: é ela que representa "onde a linha abriu". */
      const odd = Number(r.abertura);
      if (!Number.isFinite(odd) || odd <= 1.01) continue;
      const chave = String(r.mercado) as MercadoValor;
      const atual = mapa[chave];
      if (atual == null || odd > atual) mapa[chave] = odd;
    }
    return Object.keys(mapa).length ? mapa : null;
  } catch {
    return null;
  }
}

async function analisarJogo(
  m: Match,
  opts: Required<Pick<OportunidadesOpts, "minProb" | "oddMin" | "oddMax" | "usarApiFootball">> & {
    /** "api" = pode chamar a API-Football; "cache" = só cache do Neon; "off" = desligado. */
    xgModo: "api" | "cache" | "off";
  },
): Promise<AnaliseJogo | null> {
  const [hh, ah] = await Promise.all([
    getTeamHistory(m.league, m.home.id, 10).catch(() => null),
    getTeamHistory(m.league, m.away.id, 10).catch(() => null),
  ]);
  if (!hh || !ah) return null;

  /* xG pela CASCATA (Understat -> API-Football -> SportMonks), ver `xgCascade.ts`.
     Quando vem, é anexado ao histórico e o motor mescla 50% gols + 50% xG.
     Falhou tudo → segue com o xG estimado da ESPN que já vem no histórico.

     A LIGA VAI JUNTO porque o Understat precisa dela para montar a URL e para
     decidir se a competição é top-6 europeu. Sem esse argumento a cascata
     começaria na API-Football, jogando fora a fonte gratuita e mais completa.
     `xgFonte` passa a registrar QUEM respondeu (antes era sempre "api-football",
     o que fazia a UI escrever "Oficial" mesmo para estimativa). */
  if (opts.xgModo !== "off" && process.env.XG_OFICIAL_DISABLED !== "1") {
    const liga = m.leagueName || m.league;
    const buscar = opts.xgModo === "api" ? (n: string) => getXgOficial(n, liga) : getXgOficialCache;
    const [xgH, xgA] = await Promise.all([
      buscar(m.home.name).catch(() => null),
      buscar(m.away.name).catch(() => null),
    ]);
    const aplicar = (hist: typeof hh, xg: typeof xgH) => {
      if (!xg) return;
      /* `espn` nunca aparece aqui (a cascata para antes), mas o cast mantém a
         união honesta: o rótulo é o que a fonte realmente reportou. */
      const fonte = xg.source as "understat" | "api-football" | "sportmonks";
      hist.games.forEach((g) => {
        g.xgF = xg.xgFor;
        g.xgA = xg.xgAgainst;
        g.xgFonte = fonte;
      });
    };
    aplicar(hh, xgH);
    aplicar(ah, xgA);
  }

  // Uma chamada de resumo dá o H2H (normH2H) que o modelo cruza. As odds NÃO
  // vêm daqui: EV só existe com cotação da Pinnacle (ver bloco abaixo).
  const sm = await getSummaryRaw(m.league, m.id, m.state).catch(() => null);
  const h2h = sm ? normH2H(sm) : { games: [] as any[] };
  const h2hPlacares = (h2h.games || []).map((g: any) => ({
    golsCasa: Number(g.homeScore),
    golsFora: Number(g.awayScore),
    data: g.date,
  }));
  /* Veredito Estatístico: usa a base que já está na mão, sem chamada extra.
     A força dos adversários vem da classificação da liga (cache 6h, ESPN
     pública) — é o insumo do Fator de Ajuste do Adversário. Sem tabela, sai
     `undefined` e o veredito não ajusta nada. */
  const forcas = await getForcasDaLiga(m.league).catch(() => null);
  const veredito = vereditar({
    homeGames: hh.games,
    awayGames: ah.games,
    h2hGames: h2hPlacares,
    // Fator Fadiga medido contra a data do jogo, não contra "agora".
    dataJogo: m.date ? new Date(m.date).toISOString() : undefined,
    homeForcas: forcas ? forcasDosJogos(hh.games, forcas) : undefined,
    awayForcas: forcas ? forcasDosJogos(ah.games, forcas) : undefined,
  });
  /** Desfalques publicados (role = sidelined), lidos só do que o sync já gravou.
     Banco fora ou jogo não sincronizado → lista vazia → fator 1,00, sem aviso. */
  const desfalques = await desfalquesPorEspnId(m.id).catch(() => []);
  /* Escalação publicada (XI/banco/fora) e data do jogo: insumos do impacto da
     escalação e do Fator Fadiga. Sem eles o pick nasceria com o modelo antigo —
     o ledger ficaria cego para os dois fatores. Falha aqui → `null` e o motor
     não mexe no λ (Regra de Ouro: nada inventado). */
  const escalacao = await escalacaoDoJogoPorEspnId(m.id).catch(() => null);
  /* Parâmetros estruturais MEDIDOS da liga (P1): média de gols e razão de mando
     saem do próprio histórico da competição, não das constantes 2,65/1,18/0,92.
     Sem dado da liga → `null` e o motor segue exatamente como antes. */
  const parametros = paraMotor(await parametrosDaLigaEspn(m.league).catch(() => null));
  const model = runModel(m.home.name, m.away.name, hh.games, ah.games, parametros?.mediaGols ?? 2.65, { games: h2h.games }, desfalques, undefined, null, {
    escalacao,
    dataJogo: m.date,
    liga: parametros?.liga ?? null,
  });
  if (model.status !== "ok" || !model.probs) return null;

  /* ODDS: SÓ Pinnacle — ver `oddsPinnacle.ts`. A ESPN/API-Football continuam no
     resto da tela (placar, stats, H2H), mas NÃO alimentam o EV: mercado sem
     cotação da Pinnacle não tem valor. Antes aqui existia uma cascata
     "API-Football → ESPN" com preenchimento do 1X2 pelos `prices` do
     scoreboard, que é exatamente o fallback proibido: dava `valor`/`stake` em
     cima de preço de casa menor. Se a Pinnacle não cotou, `odds` é `null` e
     `avaliarOportunidades` devolve lista vazia — sem EV inventado. */
  const ancora: AncoraMapa = await ancorasPinnaclePorEspnId(m.id).catch(() => ({}));
  const odds = oddsDoValueBet(ancora);
  const fonteOdd = odds ? "Pinnacle" : "—";

  /* Abertura da Pinnacle por mercado: a odd que o ledger gravou quando este pick
     nasceu. É a base da divergência de mercado (`lib/mercadoDivergencia`).
     Sem linha no ledger → `null`, e o TRUST não sofre desconto nenhum. */
  const aberturas = await aberturasDoLedger(m.id);

  const meta: MetaJogo = {
    matchId: m.id,
    league: m.league,
    leagueName: m.leagueName,
    country: m.country,
    kickoff: m.date,
    estado: m.state === "in" ? `AO VIVO ${m.clock || ""}`.trim() : horaSP(m.date),
    state: m.state,
    home: { id: m.home.id, name: m.home.name, logo: m.home.logo },
    away: { id: m.away.id, name: m.away.name, logo: m.away.logo },
  };

  const oportunidades = avaliarOportunidades({
    meta,
    probs: model.probs,
    odds,
    extras: model.extras,
    confianca: model.confidence,
    fonteOdd,
    // Amostra = menor histórico entre os dois times, o que limita a confiança real.
    amostra: Math.min(model.sample?.home ?? 0, model.sample?.away ?? 0),
    aberturas,
    minProb: opts.minProb,
    oddMin: opts.oddMin,
    oddMax: opts.oddMax,
  });

  /* PAINEL DE CAMADAS: as cinco leituras independentes do mesmo jogo.
     A camada Dixon-Coles recebe as probabilidades do motor oficial (e não uma
     recontagem) para que o painel nunca contradiga a análise publicada. */
  const camadas = montarPainelCamadas(
    {
      homeGames: hh.games,
      awayGames: ah.games,
      odds,
      motor: {
        probs: { home: model.probs.home, draw: model.probs.draw, away: model.probs.away },
        lambdaHome: model.lambdaHome,
        lambdaAway: model.lambdaAway,
      },
    },
    { home: m.home.name, away: m.away.name },
  );

  return {
    ...meta,
    probs: model.probs,
    lambdaHome: model.lambdaHome,
    lambdaAway: model.lambdaAway,
    xgHome: model.xg.home,
    xgAway: model.xg.away,
    xgCoverage: model.xg.coverage,
    xgFonte: model.xg.fonte,
    extras: model.extras,
    topScores: model.topScores,
    confianca: model.confidence,
    rates: model.rates,
    h2hAjuste: model.h2hAjuste,
    fadiga: model.fadiga,
    ausencias: model.ausencias,
    h2h: h2hPlacares,
    veredito,
    camadas,
    odds,
    fonteOdd,
    oportunidades,
  };
}

/**
 * Analisa os jogos do dia e devolve, além das oportunidades de valor, TODOS os
 * jogos avaliados (para a UI reaproveitar as probabilidades nos cards).
 */
export async function analisarOportunidades(opts: OportunidadesOpts = {}): Promise<OportunidadesResult> {
  const date = opts.date ?? hojeSP();
  const maxMatches = clamp(opts.maxMatches ?? 8, 1, 20);
  const limit = clamp(opts.limit ?? 30, 1, 200);
  const minProb = opts.minProb ?? MIN_PROB;
  const oddMin = opts.oddMin ?? ODD_MIN;
  const oddMax = opts.oddMax ?? ODD_MAX;
  const usarApiFootball = opts.usarApiFootball ?? true;
  const maxXgApi = clamp(opts.maxXgApi ?? 10, 0, 20);

  const todos = await getAllMatches(date);
  let cands = todos.filter((m) => m.state !== "post");
  /* "principais" = catálogo real (`mainLeagues`), não `priority <= 9` do
     espn.ts: aquela lista cobria 10 códigos e excluía 8 ligas permitidas
     (Série B, Eerste Divisie, Allsvenskan, Argentina, MLS, Saudi, Conference,
     Sul-Americana). O filtro é por código da fonte e cai para nome + país. */
  if (opts.principais) cands = cands.filter(filtroLigasPrincipais);
  cands = cands
    .sort((a, b) => leagueInfo(a.league).priority - leagueInfo(b.league).priority || a.date.localeCompare(b.date))
    .slice(0, maxMatches);

  /* Passo 1 — analisa tudo usando só o cache do Neon (nenhuma chamada de xG).
     Time já cacheado ganha o xG oficial de graça; o resto fica com o estimado. */
  const base = { minProb, oddMin, oddMax, usarApiFootball };
  const primeira = await Promise.allSettled(
    cands.map((m) => analisarJogo(m, { ...base, xgModo: "cache" })),
  );
  const pass1 = primeira
    .filter((r): r is PromiseFulfilledResult<AnaliseJogo | null> => r.status === "fulfilled")
    .map((r) => r.value)
    .filter((v): v is AnaliseJogo => v !== null);

  /* Passo 2 — só os N jogos de maior valor podem gastar chamada real de xG na
     API-Football (protege a cota). Reanalisamos apenas esses e substituímos. */
  const porId = new Map(cands.map((m) => [m.id, m]));
  const nota = (a: AnaliseJogo) => {
    const melhor = a.oportunidades.reduce((mx, o) => Math.max(mx, o.valor), 0);
    if (melhor > 0) return 1 + melhor; // valor manda
    return Math.max(a.probs.home, a.probs.away, a.probs.over25, a.probs.btts);
  };
  /* Lista em lote (ex.: Forebet com `usarApiFootball: false`) só aproveita o
     cache do Neon e nunca gasta chamada real de xG. */
  const podeApi = usarApiFootball && maxXgApi > 0;
  const topIds = podeApi
    ? [...pass1]
        .sort((x, y) => nota(y) - nota(x))
        .slice(0, maxXgApi)
        .map((a) => a.matchId)
    : [];

  const segunda = await Promise.allSettled(
    topIds.map((id) => {
      const m = porId.get(id);
      return m ? analisarJogo(m, { ...base, xgModo: "api" }) : Promise.resolve(null);
    }),
  );
  const upgrades = new Map<string, AnaliseJogo>();
  for (const r of segunda) {
    if (r.status === "fulfilled" && r.value) upgrades.set(r.value.matchId, r.value);
  }

  const analisados = pass1.map((a) => upgrades.get(a.matchId) ?? a);

  const oportunidades = analisados
    .flatMap((a) => a.oportunidades)
    .sort((a, b) => b.valor - a.valor || b.evPct - a.evPct)
    .slice(0, limit);

  return {
    geradoEm: new Date().toISOString(),
    fonte: "ESPN + API-Football (odds)",
    analisados,
    oportunidades,
  };
}

/** Só as melhores oportunidades, ordenadas por valor. */
export async function getBestOpportunities(opts: OportunidadesOpts = {}): Promise<OportunidadeValor[]> {
  const { oportunidades } = await analisarOportunidades(opts);
  return oportunidades;
}
