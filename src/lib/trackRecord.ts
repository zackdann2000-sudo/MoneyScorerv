/**
 * TRACK RECORD — histórico de resultados das oportunidades de valor.
 *
 * 1) `registrarOportunidadesDoDia` grava os palpites gerados hoje (EV > 0).
 * 2) `liquidarPendentes` consulta a fonte (ESPN) dos jogos já encerrados e
 *    marca cada palpite como GREEN ou RED comparando com o placar real.
 * 3) `estatisticas` consolida total, hit rate, unidades (Half-Kelly) e ROI.
 *
 * Unidade = % da banca (stake × 100). Green lucra stake·(odd−1) em unidades;
 * Red perde a stake. ROI = lucro / valor apostado total.
 */
import { db } from "@/db";
import { valueBetHistory } from "@/db/schema";
import { eq, and, inArray, desc, asc, isNull } from "drizzle-orm";
import { getAllMatches, getSummaryRaw, normStats, type Match } from "./espn";
import { analisarOportunidades } from "./opportunitiesEngine";
import { calcularStats, type TrackStats } from "./trackStats";
import { diasCandidatos } from "./semana";
import { montarSeries, serieDoPalpite, rotuloSerie, type SerieAcertos } from "./acertosRecentes";
import { ancorasPinnaclePorEspnId } from "./oddsPinnacle";
import { afFetch, afFindFixtureId } from "./providers";
import { fixtureIdPorEspnId } from "./hub/queries";
import { syncOddsCascade } from "./hub/cascade";
import { chaveAncora } from "./comboBuilder";
import { clvPct as calcularClv, agruparPorFaixa, type ResumoFaixas } from "./clv";
import { agruparCompetencia, type ResumoCompetencia } from "./competencia";
import { montarMotivo, type MotivoPick } from "./motivoPick";
import { trustDoMotivo, agruparPorFaixaPublica, type PickConfianca, type LinhaConfianca } from "./bankers";
import type { PickBacktest } from "./backtest";

export type { TrackStats, SerieAcertos, ResumoCompetencia };
export type { MotivoPick };
export { calcularStats, montarSeries, serieDoPalpite, rotuloSerie };

type Status = "pendente" | "green" | "red" | "push";
/** O que `resultadoDoMercado` pode devolver — nunca `pendente`. */
type Resultado = "green" | "red" | "push";
type Row = {
  id: number; matchId: string; mercado: string; rotulo: string; linha: number | null;
  odd: number; evPct: number; stake: number; probModelo: number; matchDate: string;
  homeName: string; awayName: string; leagueName: string; status: string;
  homeScore: number | null; awayScore: number | null;
  oddAbertura: number | null; oddFechamento: number | null; clvPct: number | null;
  oddJusta: number | null;
};

/**
 * Dias após o kickoff a partir dos quais um jogo sem resultado é ANULADO.
 *
 * Antes desta correção, um jogo adiado/abandonado ficava `pendente` para
 * sempre: sumia do hit rate sem nunca ter sido errado. Isso é cherry-picking
 * estrutural — o oposto do que o ledger público promete. Três dias é o tempo
 * em que a ESPN já resolveu adiamento por chuva e antes de o jogo virar
 * definitivamente "perdido" no feed.
 */
const ANULACAO_DIAS = 3;

/** Dias inteiros entre uma data `YYYY-MM-DD` e hoje (America/Sao_Paulo). */
function diasDesde(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return 0;
  const alvo = Date.UTC(y, m - 1, d);
  const agora = new Date();
  const hoje = Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate());
  return Math.floor((hoje - alvo) / 86400000);
}

/* ------------------------------------------------------------------ */
/* 0. CLV — odd da Pinnacle (abertura e fechamento)                     */
/* ------------------------------------------------------------------ */

/**
 * Mercado nosso → chave (market|selection) da odd da Pinnacle no Hub.
 *
 * Só entra o que a Pinnacle realmente cota (`hub_bookmaker_odd`). Cartões e
 * escanteios ficam de fora de propósito: sem par Pinnacle não existe CLV, e
 * estimar com outra casa contradiz a regra do projeto.
 */
const MERCADO_PINNACLE: Record<string, { market: string; selection: string }> = {
  home: { market: "1X2", selection: "Home" },
  draw: { market: "1X2", selection: "Draw" },
  away: { market: "1X2", selection: "Away" },
  btts: { market: "BTTS", selection: "Yes" },
  over25: { market: "Over/Under", selection: "Over 2.5" },
  under25: { market: "Over/Under", selection: "Under 2.5" },
};

/**
 * Odd da Pinnacle para um pick, lida só do banco (nenhum fornecedor é chamado).
 * `null` quando o jogo não está no Hub, quando a Pinnacle não cotou o mercado
 * ou quando o mercado não tem par Pinnacle.
 */
async function oddPinnacleDoPick(espnId: string, mercado: string): Promise<number | null> {
  const alvo = MERCADO_PINNACLE[mercado];
  if (!alvo || !espnId) return null;
  const mapa = await ancorasPinnaclePorEspnId(espnId);
  const odd = mapa[chaveAncora(alvo.market, alvo.selection)];
  return Number.isFinite(odd) && odd > 1.01 ? odd : null;
}

/** Teto de leituras de âncora por execução (protege a lambda e o banco). */
const MAX_ANCORAS = 60;

/**
 * Teto de SYNCS de odds sob demanda por execução.
 *
 * Cada sync é uma chamada de fornecedor (SportMonks), então o número precisa
 * ser pequeno: o registro do dia publica poucas dezenas de picks e o orçamento
 * da lambda é 300 s. Os que sobrarem ficam sem abertura nesta passagem e a
 * próxima tentativa é na execução seguinte — melhor sem CLV do que sem pick.
 */
const MAX_SYNC_SOB_DEMANDA = 12;

const dataSP = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }); // YYYY-MM-DD

/* ------------------------------------------------------------------ */
/* 1. Registro                                                          */
/* ------------------------------------------------------------------ */

export async function registrarOportunidadesDoDia(opts: {
  date?: string; maxMatches?: number; maxXgApi?: number; limite?: number;
} = {}) {
  const r = await analisarOportunidades({
    date: opts.date,
    maxMatches: opts.maxMatches ?? 8,
    maxXgApi: opts.maxXgApi ?? 6,
  });
  /*
   * Motivo congelado: o snapshot é montado com a análise do MESMO instante em
   * que o pick nasce. `analisados` traz o λ e o xG que aquele jogo recebeu
   * (inclusive o upgrade de xG oficial do passo 2), então o retrato bate com a
   * probabilidade gravada — não é reconstrução posterior.
   */
  const analises = new Map(r.analisados.map((a) => [a.matchId, a]));
  const agoraIso = new Date().toISOString();

  /*
   * GARANTIA DO λ: um pick só é registrado se a análise do jogo estiver em mãos.
   *
   * Antes, oportunidade sem análise caía em `montarMotivo(o, {})` e gravava um
   * motivo sem `lambdaCasa`/`lambdaFora` — em silêncio. Isso quebra a auditoria:
   * sem o λ congelado não dá para reconstruir a grade de placares daquele pick,
   * então ele fica fora de qualquer medição posterior (foi o que aconteceu com
   * os 18 picks antigos no `rho:brier`). Aqui a falha não é mais muda: o pick
   * não entra no ledger e o motivo aparece em `avisos`.
   *
   * Em operação normal o `analises` cobre todas as oportunidades (elas nascem
   * de `analisados` dentro de `analisarOportunidades`), então o descarte deve
   * ser sempre ZERO — se aparecer no cron, é bug a investigar, não rotina.
   */
  const semAnalise: typeof r.oportunidades = [];
  const rows: (typeof valueBetHistory.$inferInsert)[] = [];
  for (const o of r.oportunidades) {
    const a = analises.get(o.matchId);
    if (!a) {
      semAnalise.push(o);
      continue;
    }
    rows.push({
      matchId: o.matchId,
      mercado: o.mercado,
      rotulo: o.rotulo,
      linha: o.linha,
      odd: o.odd,
      evPct: o.evPct,
      stake: o.stake,
      probModelo: o.probModelo,
      /** Odd justa congelada na COLUNA (não só no motivo): o ledger ordena por ela. */
      oddJusta:
        o.probModelo > 0 && o.probModelo < 1 ? +(1 / o.probModelo).toFixed(3) : null,
      matchDate: dataSP(o.kickoff),
      homeName: o.home.name,
      awayName: o.away.name,
      leagueName: o.leagueName,
      status: "pendente" as Status,
      motivo: montarMotivo(
        o,
        {
          lambdaHome: a.lambdaHome,
          lambdaAway: a.lambdaAway,
          xgHome: a.xgHome,
          xgAway: a.xgAway,
          xgFonte: a.xgFonte,
          xgCoverage: a.xgCoverage,
          probs: a.probs,
          /* Ajustes do último quilômetro: congelados junto com o λ para que o
             pick seja auditavelmente "com" ou "sem" fator de fadiga/ausência. */
          fadiga: a.fadiga,
          ausencias: a.ausencias,
        },
        agoraIso,
      ),
    });
  }
  let novos = 0;
  /** Motivos visíveis para o `registrados: 0` — antes todos viravam silêncio. */
  const avisos: string[] = [];
  if (semAnalise.length) {
    avisos.push(
      `${semAnalise.length} oportunidade(s) sem análise do jogo e por isso NÃO registradas (sem λ congelado): ${semAnalise
        .slice(0, 5)
        .map((o) => `${o.home.name}×${o.away.name} ${o.mercado}`)
        .join(", ")}`,
    );
  }

  /**
   * Opening line: a odd da Pinnacle no instante em que o pick nasce.
   * É a metade que ninguém pode recuperar depois — o Hub sobrescreve a cotação.
   * Sem âncora Pinnacle a coluna fica nula e o pick simplesmente não terá CLV.
   */
  let comAncora = 0;
  /** Âncoras obtidas só depois de puxar as odds sob demanda (diagnóstico). */
  let comSyncSobDemanda = 0;
  let syncsFeitos = 0;
  let semFixture = 0;

  for (const row of rows.slice(0, MAX_ANCORAS)) {
    const espnId = String(row.matchId ?? "");
    const mercado = String(row.mercado ?? "");
    let odd = await oddPinnacleDoPick(espnId, mercado);

    /**
     * FALLBACK SOB DEMANDA — a correção do CLV vazio.
     *
     * O sync de odds do cron só cobre uma janela rolante (`liveState='NS'` e
     * `matchDate` entre agora e agora+horas) com teto `maxOdds`. Pick publicado
     * fora dessa janela nunca achava a Pinnacle no Hub e `odd_abertura` ficava
     * nula — foi por isso que 23 de 24 picks ficaram sem CLV.
     *
     * Aqui puxamos as odds do jogo EXATO que estamos publicando, no momento em
     * que publicamos. É o único instante em que a odd de abertura ainda existe:
     * depois o fornecedor sobrescreve a cotação e a metade se perde para sempre.
     *
     * Proteções: teto de syncs, erro nunca derruba o registro, e o pick é
     * gravado mesmo sem âncora (CLV nulo é honesto; pick perdido não é).
     */
    if (odd == null && syncsFeitos < MAX_SYNC_SOB_DEMANDA) {
      const fixtureId = await fixtureIdPorEspnId(espnId);
      if (fixtureId == null) {
        semFixture++;
      } else {
        syncsFeitos++;
        try {
          await syncOddsCascade(fixtureId);
          odd = await oddPinnacleDoPick(espnId, mercado);
          if (odd != null) comSyncSobDemanda++;
        } catch (e) {
          console.error(
            `[track-record] sync de odds sob demanda falhou (fixture ${fixtureId}):`,
            e instanceof Error ? e.message : String(e),
          );
        }
      }
    }

    if (odd != null) {
      row.oddAbertura = odd;
      comAncora++;
    }
  }

  if (rows.length) {
    try {
      const ins = await db.insert(valueBetHistory).values(rows).onConflictDoNothing();
      novos = ins?.rowCount ?? 0;
    } catch (e) {
      // Aqui havia um `catch {}`. Com ele, `registrados: 0` podia significar
      // três problemas diferentes: schema faltando, DB fora do ar, ou a
      // constraint nova do M4 recusando um status inesperado. Silêncio em
      // pipeline de dinheiro é o pior diagnóstico possível.
      const msg = e instanceof Error ? e.message : String(e);
      avisos.push(`insert em value_bet_history falhou: ${msg}`);
      console.error("[track-record] insert falhou:", msg);
    }
  }
  return {
    geradoEm: new Date().toISOString(),
    oportunidades: r.oportunidades.length,
    registrados: novos,
    /** Quantos picks nasceram com odd de abertura da Pinnacle (base do CLV). */
    comOddAbertura: comAncora,
    semOddAbertura: rows.length - comAncora,
    /** Diagnóstico do CLV: syncs disparados, quantos deram âncora, jogos sem fixture. */
    clvSync: { sobDemanda: syncsFeitos, recuperados: comSyncSobDemanda, semFixture },
    /** Oportunidades descartadas por falta de análise — deve ser sempre 0. */
    semAnalise: semAnalise.length,
    avisos,
  };
}

/* ------------------------------------------------------------------ */
/* 2. Liquidação                                                        */
/* ------------------------------------------------------------------ */

function resultadoDoMercado(mercado: string, linha: number | null, dados: {
  gols: number; golsCasa: number; golsFora: number; cartoes: number | null; escanteios: number | null;
}): Resultado | null {
  const { gols, golsCasa, golsFora, cartoes, escanteios } = dados;
  /** Evento binário ou linha .5: não existe empate técnico, só green/red. */
  const bin = (ok: boolean): Resultado => (ok ? "green" : "red");
  /**
   * Linha INTEIRA pode empatar. 3 cartões na linha 3 devolve o stake (push);
   * antes desta correção isso era gravado como red — prejuízo inventado.
   */
  const sobre = (valor: number, l: number): Resultado =>
    valor === l ? "push" : valor > l ? "green" : "red";
  const sob = (valor: number, l: number): Resultado =>
    valor === l ? "push" : valor < l ? "green" : "red";

  switch (mercado) {
    case "home": return bin(golsCasa > golsFora);
    case "draw": return bin(golsCasa === golsFora);
    case "away": return bin(golsFora > golsCasa);
    case "over25": return bin(gols > 2.5);
    case "under25": return bin(gols < 2.5);
    case "btts": return bin(golsCasa > 0 && golsFora > 0);
    case "cards_over": return cartoes == null ? null : sobre(cartoes, linha ?? 3.5);
    case "cards_under": return cartoes == null ? null : sob(cartoes, linha ?? 3.5);
    case "corners_over": return escanteios == null ? null : sobre(escanteios, linha ?? 9.5);
    case "corners_under": return escanteios == null ? null : sob(escanteios, linha ?? 9.5);
    default: return null;
  }
}

export async function liquidarPendentes(opts: { dias?: number } = {}) {
  const dias = opts.dias ?? 10;
  const pendentes = await db
    .select()
    .from(valueBetHistory)
    .where(eq(valueBetHistory.status, "pendente"))
    .then((rows) => rows as Row[]);

  const porData = new Map<string, Row[]>();
  for (const p of pendentes) {
    const arr = porData.get(p.matchDate) || [];
    arr.push(p);
    porData.set(p.matchDate, arr);
  }

  let liquidados = 0;
  /** Linhas anuladas por timeout (jogo abandonado/adiado ou fora da fonte). */
  let anulados = 0;
  /** Linhas liquidadas com a API-Football no lugar da ESPN. */
  let reconciliados = 0;
  const falhas: string[] = [];
  const avisos: string[] = [];
  const resumo = { green: 0, red: 0, push: 0 };
  /** Quantas closing lines (CLV) foram gravadas nesta passagem. */
  let capturados = 0;
  let semFonte = 0;
  let leituras = 0;

  // Jogos por dia, buscados no máximo uma vez cada. `null` = a fonte falhou.
  const jogosCache = new Map<string, Match[] | null>();
  async function jogosDoDia(ymd: string): Promise<Match[] | null> {
    if (!jogosCache.has(ymd)) {
      try {
        jogosCache.set(ymd, await getAllMatches(ymd));
      } catch (e) {
        // Antes: `continue` calado. Uma fonte fora do ar fazia o dia inteiro
        // parecer "nada a liquidar", e os palpites ficavam pendentes para sempre.
        const msg = e instanceof Error ? e.message : String(e);
        avisos.push(`fonte falhou em ${ymd}: ${msg}`);
        console.error(`[track-record] getAllMatches(${ymd}) falhou:`, msg);
        jogosCache.set(ymd, null);
      }
    }
    return jogosCache.get(ymd) ?? null;
  }

  /**
   * O `match_date` gravado no registro nem sempre é o dia em que a fonte lista
   * o jogo: o horário local (America/Sao_Paulo) e o fuso do provedor discordam,
   * e um jogo que começa 21h de sábado aparece no feed de domingo (ou vice-versa).
   * Sem o fallback nos dias vizinhos, a pick ficava "pendente" para sempre —
   * justamente o caso do Tigres UANL x América (match_date 11-22, feed 11-21).
   */
  async function acharJogo(matchId: string, data: string): Promise<Match | undefined> {
    for (const ymd of diasCandidatos(data)) {
      const jogos = await jogosDoDia(ymd);
      if (!jogos) continue;
      const m = jogos.find((j) => j.id === matchId);
      if (m) return m;
    }
    return undefined;
  }

  for (const [data, rows] of porData) {
    // cache de estatísticas por matchId (cartões/escanteios exigem summary)
    const statsCache = new Map<string, { cartoes: number; escanteios: number } | null>();

    for (const row of rows) {
      const m = row.matchId ? await acharJogo(row.matchId, data) : undefined;

      /**
       * Anula uma linha que nunca vai fechar, gravando o motivo.
       *
       * `push` (e não exclusão) porque o stake volta: ROI-neutro é honesto,
       * desaparecer com a pick não é. `settlementNote` explica ao leitor por que
       * aquela linha não conta — inclusive a de "a fonte não cobre esta liga".
       */
      async function anular(motivo: string) {
        try {
          const r = await db.update(valueBetHistory).set({
            status: "push" as Status,
            settlementNote: motivo,
            settledAt: new Date(),
          }).where(and(eq(valueBetHistory.id, row.id), eq(valueBetHistory.status, "pendente")));
          if ((r?.rowCount ?? 0) > 0) {
            liquidados++;
            anulados++;
            resumo.push++;
          }
        } catch (e) {
          falhas.push(String(row.id));
          avisos.push(`anulação ${row.id} falhou: ${e instanceof Error ? e.message : String(e)}`);
        }
      }

      if (!m) {
        // Jogo sumiu do feed. Só anulamos depois do prazo: antes disso pode ser
        // só o fuso (o jogo de 21h de sábado aparece no feed de domingo).
        if (diasDesde(data) >= ANULACAO_DIAS) await anular("no-result");
        continue;
      }

      /**
       * CLOSING LINE. Assim que o jogo saiu do "pré", a cotação que está no Hub
       * é a última leitura da Pinnacle que existe — é o fechamento possível sem
       * histórico de odds. Gravamos na primeira passagem do cron e nunca
       * sobrescrevemos (o primeiro valor é o mais próximo do apito inicial).
       */
      let fechamento: { oddFechamento: number; clvPct: number | null; fechamentoEm: Date } | null = null;
      if (m.state !== "pre" && row.oddFechamento == null && leituras < MAX_ANCORAS) {
        leituras++;
        const odd = await oddPinnacleDoPick(row.matchId, row.mercado);
        if (odd != null) {
          fechamento = {
            oddFechamento: odd,
            clvPct: calcularClv(row.oddAbertura, odd),
            fechamentoEm: new Date(),
          };
        } else {
          semFonte++;
        }
      }

      if (m.state !== "post" || m.home.score == null || m.away.score == null) {
        // Jogo em andamento: a closing line já pode ser registrada mesmo sem
        // resultado. `isNull` na condição garante que ninguém regrava.
        if (fechamento) {
          try {
            await db.update(valueBetHistory).set(fechamento)
              .where(and(eq(valueBetHistory.id, row.id), isNull(valueBetHistory.oddFechamento)));
            capturados++;
          } catch (e) {
            avisos.push(`fechamento ${row.id} falhou: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
        /**
         * TIMEOUT. Sem isto o adiado/abandonado ficava `pendente` para sempre e
         * saía do hit rate sem nunca ter sido errado — cherry-picking pelo
         * silêncio. `abandoned` quando o jogo começou e não terminou,
         * `no-result` quando nunca saiu do pré.
         */
        if (diasDesde(data) >= ANULACAO_DIAS) {
          await anular(m.state === "post" ? "abandoned" : "no-result");
        }
        continue;
      }

      const golsCasa = m.home.score, golsFora = m.away.score;
      let cartoes: number | null = null, escanteios: number | null = null;

      if (row.mercado.startsWith("cards") || row.mercado.startsWith("corners")) {
        if (!statsCache.has(row.matchId)) {
          try {
            const sm = await getSummaryRaw(m.league, m.id, "post");
            const s = sm ? normStats(sm, m.home.id) : null;
            const v = (k: string, side: "home" | "away") => {
              const rowS = s?.find((x: any) => x.key === k);
              return rowS ? Number(String(side === "home" ? rowS.home : rowS.away)) : null;
            };
            const yh = v("yellowCards", "home") ?? 0, ya = v("yellowCards", "away") ?? 0;
            const rh = v("redCards", "home") ?? 0, ra = v("redCards", "away") ?? 0;
            const ch = v("wonCorners", "home") ?? 0, ca = v("wonCorners", "away") ?? 0;
            statsCache.set(row.matchId, { cartoes: yh + ya + rh + ra, escanteios: ch + ca });
          } catch {
            statsCache.set(row.matchId, null);
          }
        }
        const st = statsCache.get(row.matchId);
        cartoes = st?.cartoes ?? null;
        escanteios = st?.escanteios ?? null;
      }

      /**
       * RECONCILIAÇÃO. A ESPN é primária (sem cota, já em produção). Mas quando
       * ela não tem as estatísticas do jogo — liga fora do mapa de códigos, ou
       * summary vazio — caímos na API-Football em vez de deixar a pick pendente.
       *
       * A cota é a razão de ser sob demanda: só chamamos quando o dado falta,
       * nunca para "conferir" uma linha que já fechou.
       */
      let fonte: "espn" | "api-football" | "both" = "espn";
      let afScore: { golsCasa: number; golsFora: number } | null = null;
      if (
        (row.mercado.startsWith("cards") && cartoes == null) ||
        (row.mercado.startsWith("corners") && escanteios == null)
      ) {
        try {
          const alvo = await afFindFixtureId(m.home.name, m.away.name, m.date);
          if (alvo) {
            const d = await afFetch(`/fixtures?id=${alvo.id}`, 900000);
            const f = d?.response?.[0];
            const sts: any[] = f?.statistics || [];
            const soma = (tipo: string) => {
              const vals = sts
                .map((s) => s?.statistics?.find((x: any) => x?.type === tipo)?.value)
                .map((v) => (v == null ? null : Number(v)))
                .filter((v): v is number => v != null && Number.isFinite(v));
              return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
            };
            const cartoesAf = (() => {
              const y = soma("Yellow Cards"), r = soma("Red Cards");
              return y == null && r == null ? null : (y ?? 0) + (r ?? 0);
            })();
            const cantosAf = soma("Corner Kicks");
            if (cartoes == null && cartoesAf != null) cartoes = cartoesAf;
            if (escanteios == null && cantosAf != null) escanteios = cantosAf;
            if (f?.goals?.home != null && f?.goals?.away != null) {
              afScore = { golsCasa: Number(f.goals.home), golsFora: Number(f.goals.away) };
            }

            /**
             * CONFLITO NÃO VIRA GREEN. Se as duas fontes discordam no placar ou
             * na contagem, a linha fica PENDENTE com nota e vai para revisão.
             * Escolher a fonte que dá acerto é exatamente o que acusamos o
             * mercado de fazer — aqui não fazemos.
             */
            const conflitoPlacar = afScore && (afScore.golsCasa !== golsCasa || afScore.golsFora !== golsFora);
            if (conflitoPlacar) {
              try {
                await db.update(valueBetHistory).set({ settlementNote: "source-conflict" })
                  .where(and(eq(valueBetHistory.id, row.id), eq(valueBetHistory.status, "pendente")));
              } catch { /* nota é best-effort: não derruba a passagem */ }
              avisos.push(`conflito de placar ${row.id} (${row.homeName}×${row.awayName}): ESPN ${golsCasa}-${golsFora} vs AF ${afScore!.golsCasa}-${afScore!.golsFora}`);
              continue;
            }
            fonte = "api-football";
            reconciliados++;
          }
        } catch (e) {
          avisos.push(`API-Football indisponível para ${row.id}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }

      const status = resultadoDoMercado(row.mercado, row.linha, {
        gols: golsCasa + golsFora, golsCasa, golsFora, cartoes, escanteios,
      });
      if (!status) {
        /**
         * Mercado de contagem sem estatística em NENHUMA fonte. Não é green nem
         * red: depois do prazo vira push anotado, para não poluir o pendente.
         */
        if (diasDesde(data) >= ANULACAO_DIAS) await anular("no-stats");
        continue;
      }

      try {
        await db.update(valueBetHistory).set({
          status,
          homeScore: golsCasa,
          awayScore: golsFora,
          settledAt: new Date(),
          settledSource: fonte,
          settlementNote: status === "push" ? "push-line" : null,
          // Uma única UPDATE leva o resultado e o fechamento quando os dois
          // chegam na mesma passagem do cron.
          ...(fechamento ?? {}),
        }).where(and(eq(valueBetHistory.id, row.id), eq(valueBetHistory.status, "pendente")));
        if (fechamento) capturados++;
        liquidados++;
        resumo[status]++;
      } catch {
        falhas.push(String(row.id));
      }
    }
  }

  return {
    liquidados,
    /** Quantas linhas foram ANULADAS (não somem, viram push com nota). */
    anulados,
    /** Quantas precisaram da API-Football porque a ESPN não tinha o dado. */
    reconciliados,
    resumo,
    falhas,
    avisos,
    /** CLV: fechamentos gravados nesta passagem / jogos sem cotação Pinnacle. */
    clv: { fechamentos: capturados, semOddPinnacle: semFonte },
  };
}

/* ------------------------------------------------------------------ */
/* 3. Estatísticas                                                      */
/* ------------------------------------------------------------------ */

export async function estatisticas(): Promise<TrackStats> {
  const rows = (await db.select().from(valueBetHistory)) as Row[];
  return calcularStats(rows);
}

/**
 * Track record por FAIXA DE ODD, com CLV médio por faixa.
 *
 * Só leitura: a conta toda está em `clv.ts` (puro, testado). Falha de banco
 * devolve o resumo vazio — a tela mostra o estado vazio, nunca número fake.
 */
export async function faixasDeOdd(): Promise<ResumoFaixas> {
  try {
    const rows = await db
      .select({
        odd: valueBetHistory.odd,
        status: valueBetHistory.status,
        clvPct: valueBetHistory.clvPct,
      })
      .from(valueBetHistory);
    return agruparPorFaixa(rows);
  } catch (e) {
    console.error("[track-record] faixasDeOdd falhou:", e instanceof Error ? e.message : String(e));
    return agruparPorFaixa([]);
  }
}

/* ------------------------------------------------------------------ */
/* 3c. Faixas públicas de confiança (tabela do /desempenho)           */
/* ------------------------------------------------------------------ */

/**
 * Acerto por faixa de TRUST nos 4 níveis públicos (`FAIXAS_PUBLICAS`).
 *
 * Lê o ledger inteiro com a nota congelada no `motivo` — a mesma fonte do
 * `/bankers` — e agrupa na régua de 4 níveis. A conta é de `bankers.ts`
 * (puro, testado): aqui só há I/O.
 *
 * Falha de banco devolve lista vazia: a tela mostra o estado vazio em vez de
 * taxa inventada, do mesmo jeito que `faixasDeOdd`.
 */
export async function faixasDeConfianca(): Promise<LinhaConfianca[]> {
  try {
    const picks = await picksComConfianca();
    return agruparPorFaixaPublica(picks);
  } catch (e) {
    console.error("[track-record] faixasDeConfianca falhou:", e instanceof Error ? e.message : String(e));
    return agruparPorFaixaPublica([]);
  }
}

/* ------------------------------------------------------------------ */
/* 3b. Competência do modelo por liga × mercado                        */
/* ------------------------------------------------------------------ */

/**
 * Acerto, Brier e ROI de cada par liga × mercado do ledger.
 *
 * Só leitura: a conta toda está em `competencia.ts` (puro, testado). Um par com
 * menos de `MIN_AMOSTRA` liquidações volta em `aguardando` — a tela mostra
 * "Aguardando dados" em vez de publicar 2 acertos em 3 como se fosse taxa.
 *
 * Falha de banco devolve o resumo vazio (a tela mostra o estado vazio, nunca
 * número fake) e deixa rastro no log — mesmo contrato de `faixasDeOdd`.
 */
export async function competenciaPorLigaMercado(): Promise<ResumoCompetencia> {
  try {
    const rows = await db
      .select({
        leagueName: valueBetHistory.leagueName,
        mercado: valueBetHistory.mercado,
        rotulo: valueBetHistory.rotulo,
        linha: valueBetHistory.linha,
        status: valueBetHistory.status,
        probModelo: valueBetHistory.probModelo,
        odd: valueBetHistory.odd,
      })
      .from(valueBetHistory);
    return agruparCompetencia(rows);
  } catch (e) {
    console.error("[track-record] competenciaPorLigaMercado falhou:", e instanceof Error ? e.message : String(e));
    return agruparCompetencia([]);
  }
}

/* ------------------------------------------------------------------ */
/* 3c. Motivo congelado — últimas picks com o retrato da decisão        */
/* ------------------------------------------------------------------ */

export type PickComMotivo = {
  id: number;
  matchDate: string;
  homeName: string;
  awayName: string;
  leagueName: string;
  mercado: string;
  rotulo: string;
  linha: number | null;
  odd: number;
  probModelo: number;
  evPct: number;
  stake: number;
  status: string;
  homeScore: number | null;
  awayScore: number | null;
  /** `null` = pick registrado antes da coluna existir. */
  motivo: MotivoPick | null;
};

/**
 * Últimas picks do ledger com o motivo congelado, mais recentes primeiro.
 * Alimenta o bloco "Ver detalhes" do Track Record. Falha de banco devolve
 * lista vazia (a tela mostra o estado vazio, nunca um motivo inventado).
 */
export async function ultimasPicksComMotivo(limite = 20): Promise<PickComMotivo[]> {
  try {
    const rows = await db
      .select({
        id: valueBetHistory.id,
        matchDate: valueBetHistory.matchDate,
        homeName: valueBetHistory.homeName,
        awayName: valueBetHistory.awayName,
        leagueName: valueBetHistory.leagueName,
        mercado: valueBetHistory.mercado,
        rotulo: valueBetHistory.rotulo,
        linha: valueBetHistory.linha,
        odd: valueBetHistory.odd,
        probModelo: valueBetHistory.probModelo,
        evPct: valueBetHistory.evPct,
        stake: valueBetHistory.stake,
        status: valueBetHistory.status,
        homeScore: valueBetHistory.homeScore,
        awayScore: valueBetHistory.awayScore,
        motivo: valueBetHistory.motivo,
      })
      .from(valueBetHistory)
      .orderBy(desc(valueBetHistory.id))
      .limit(Math.min(Math.max(1, limite), 100));
    return rows.map((r) => ({ ...r, motivo: (r.motivo as MotivoPick | null) ?? null }));
  } catch (e) {
    console.error("[track-record] ultimasPicksComMotivo falhou:", e instanceof Error ? e.message : String(e));
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* 3c-bis. Picks com a nota de confiança (base da tela /bankers)       */
/* ------------------------------------------------------------------ */

/**
 * O ledger inteiro no recorte que a régua de Banker precisa.
 *
 * A nota TRUST só existe congelada em `motivo`; então a coluna `motivo` vem
 * junto e a extração é feita por `trustDoMotivo` (puro, testado). Pick anterior
 * à coluna volta com `trust: null` — e a régua cai na probabilidade do modelo em
 * vez de inventar nota.
 *
 * `limite` protege a lambda: 5.000 linhas é mais do que anos de registro diário
 * com o ritmo atual. Falha de banco devolve lista vazia (a tela mostra estado
 * vazio, nunca número fake) e deixa rastro no log.
 */
export async function picksComConfianca(limite = 5000): Promise<PickConfianca[]> {
  try {
    const rows = await db
      .select({
        id: valueBetHistory.id,
        matchId: valueBetHistory.matchId,
        matchDate: valueBetHistory.matchDate,
        homeName: valueBetHistory.homeName,
        awayName: valueBetHistory.awayName,
        leagueName: valueBetHistory.leagueName,
        mercado: valueBetHistory.mercado,
        rotulo: valueBetHistory.rotulo,
        linha: valueBetHistory.linha,
        odd: valueBetHistory.odd,
        probModelo: valueBetHistory.probModelo,
        evPct: valueBetHistory.evPct,
        stake: valueBetHistory.stake,
        status: valueBetHistory.status,
        clvPct: valueBetHistory.clvPct,
        homeScore: valueBetHistory.homeScore,
        awayScore: valueBetHistory.awayScore,
        motivo: valueBetHistory.motivo,
      })
      .from(valueBetHistory)
      .orderBy(desc(valueBetHistory.id))
      .limit(Math.min(Math.max(1, limite), 20000));

    return rows.map((r) => {
      const nota = trustDoMotivo(r.motivo);
      return {
        ...r,
        /* `odd` é `notNull default 0` no banco: zero significa "sem cotação",
           não "odd de 0". Vira `null` para a tela e a média não mentirem. */
        odd: r.odd != null && r.odd > 1 ? r.odd : null,
        trust: nota.trust,
        trustRotulo: nota.rotulo,
        porque: nota.porque,
      };
    });
  } catch (e) {
    console.error("[track-record] picksComConfianca falhou:", e instanceof Error ? e.message : String(e));
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* 3d. Backtest — o ledger cru para o Validador                        */
/* ------------------------------------------------------------------ */

/**
 * Picks liquidadas em ordem cronológica, para o backtest.
 *
 * Devolve o ledger cru (sem agregar): o recorte por liga/mercado/janela é feito
 * em `backtest.ts` (puro, testado), e a tela precisa das mesmas linhas para
 * montar as opções do seletor.
 *
 * `limite` protege a lambda: 3.000 liquidações cobrem anos de operação com o
 * ritmo atual do registro diário.
 */
export async function picksParaBacktest(limite = 3000): Promise<PickBacktest[]> {
  try {
    const rows = await db
      .select({
        id: valueBetHistory.id,
        data: valueBetHistory.matchDate,
        status: valueBetHistory.status,
        odd: valueBetHistory.odd,
        leagueName: valueBetHistory.leagueName,
        mercado: valueBetHistory.mercado,
        rotulo: valueBetHistory.rotulo,
        linha: valueBetHistory.linha,
        homeName: valueBetHistory.homeName,
        awayName: valueBetHistory.awayName,
      })
      .from(valueBetHistory)
      .where(inArray(valueBetHistory.status, ["green", "red"]))
      .orderBy(asc(valueBetHistory.matchDate), asc(valueBetHistory.id))
      .limit(Math.min(Math.max(1, limite), 10_000));
    return rows;
  } catch (e) {
    console.error("[track-record] picksParaBacktest falhou:", e instanceof Error ? e.message : String(e));
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* 4. Acertos recentes (selo "IA Acertou os 3 últimos")                 */
/* ------------------------------------------------------------------ */

/**
 * Carrega o histórico liquidado (mais recente primeiro) e monta o mapa
 * `time|mercado → série` usado pelo selo. Erro de banco → mapa vazio (nenhum
 * selo é mostrado: nunca inventamos acerto).
 */
export async function seriesAcertosRecentes(
  opts: { janela?: number; minimo?: number; limite?: number } = {},
): Promise<Map<string, SerieAcertos>> {
  const limite = opts.limite ?? 400;
  let rows: Row[] = [];
  try {
    rows = (await db
      .select()
      .from(valueBetHistory)
      .where(inArray(valueBetHistory.status, ["green", "red"]))
      .orderBy(desc(valueBetHistory.id))
      .limit(limite)) as Row[];
  } catch (e) {
    // Falha de banco continua virando mapa vazio (nenhum selo é mostrado:
    // nunca inventamos acerto), mas agora deixa rastro no log.
    console.error("[track-record] seriesAcertosRecentes falhou:", e instanceof Error ? e.message : String(e));
    return new Map();
  }
  return montarSeries(rows, opts);
}

/**
 * Anota nas oportunidades o campo `acertosRecentes` + `serieRecente`
 * ("3/3"), consultando o Track Record UMA vez para a lista inteira.
 *
 * Muta o array recebido (os objetos já vão ser serializados na página) e
 * devolve a mesma lista para facilitar o uso em cadeia.
 */
export async function anotarAcertosRecentes<T extends { home: { name: string }; away: { name: string }; mercado: string }>(
  oportunidades: T[],
  opts: { janela?: number; minimo?: number } = {},
): Promise<T[]> {
  if (!oportunidades.length) return oportunidades;
  const mapa = await seriesAcertosRecentes(opts);
  if (!mapa.size) return oportunidades;

  for (const o of oportunidades) {
    const hit = serieDoPalpite(mapa, o.home.name, o.away.name, o.mercado);
    if (!hit) continue;
    const alvo = o as T & { acertosRecentes?: boolean; serieRecente?: string | null };
    alvo.acertosRecentes = hit.serie.acertosRecentes;
    alvo.serieRecente = rotuloSerie(hit.serie);
  }
  return oportunidades;
}