/**
 * TABELA DE JUSTIÇA — xPoints e xGDiff por time (cálculo PURO, sem banco/rede).
 *
 * Por que existe: a classificação oficial responde "quem fez mais pontos". Ela
 * não responde "quem DEVERIA ter feito mais pontos". A tabela de justiça
 * recalcula a temporada com o MESMO motor Poisson/Dixon-Coles da tela de
 * análise (`lib/model.ts`) e devolve os pontos esperados (xPts) e o saldo de
 * gols esperado (xGDiff) de cada time. `xPts − pontos` é a coluna que o
 * torcedor procura: quem está devendo e quem está roubando.
 *
 * Decisões que não podem mudar:
 *
 *  1. **Um jogo de cada vez, FORA da amostra.** Para projetar o jogo do time A
 *     contra B, as forças de A e B são recalculadas SEM esse jogo (`excluir`).
 *     Rodar o jogo dentro da própria amostra inflaria o λ e a tabela viraria
 *     uma paráfrase da tabela real (o bug silencioso clássico do xG table).
 *  2. **xG entra quando a fonte publicou.** `teamRates` já mescla 50% gols +
 *     50% xG quando `xgF/xgA` existem; sem xG o motor cai para gols puros.
 *     Nunca inventamos xG — a cobertura é publicada junto da tabela.
 *  3. **Mesma conta do motor.** `forcasRelativas` + `HOME_ADV`/`AWAY_ADJ` +
 *     `dcTau`/`gradeMaxPara` vêm de `lib/model.ts`; nada é reformulado aqui. A
 *     única diferença é que não aplicamos os fatores de contexto (escalação,
 *     H2H): a tabela olha a temporada inteira, não um jogo específico.
 *  4. **Sem jogo, sem tabela.** Lista vazia devolve `linhas: []` — a tela diz
 *     "sem dados" em vez de mostrar zeros que parecem classificação.
 */
import {
  AWAY_ADJ,
  dcTau,
  forcasRelativas,
  gradeMaxPara,
  HOME_ADV,
  poissonPmf,
  RHO,
  teamRates,
  type HistGame,
} from "../model";
import { MEDIA_LIGA_PADRAO } from "./amostra";

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round = (v: number, digits = 2) => Number(v.toFixed(digits));

/** Piso/teto do λ — os mesmos da tela de análise (`runHubModel`). */
const LAMBDA_MIN = 0.15;
const LAMBDA_MAX = 5.5;
/** Total de gols por jogo usado quando a liga ainda não tem amostra confiável. */
const MEDIA_LIGA_TOTAL_PADRAO = MEDIA_LIGA_PADRAO * 2;

export type JogoJustica = {
  /** Id interno do jogo (`hub_fixture.id`) — só serve para o recorte fora da amostra. */
  id: number;
  homeTeamId: number;
  awayTeamId: number;
  homeGoals: number;
  awayGoals: number;
  /** xG oficial do mandante/visitante, quando a fonte publicou. `null` = não houve. */
  xgHome?: number | null;
  xgAway?: number | null;
};

export type TimeJustica = {
  teamId: number;
  teamName: string;
  teamLogo?: string | null;
  /** Pontos oficiais do retrato (`hub_standing`). Ausente = calculado dos jogos. */
  pontos?: number | null;
};

export type LinhaJustica = {
  position: number;
  teamId: number;
  teamName: string;
  teamLogo: string | null;
  jogos: number;
  /** Pontos esperados pelo modelo (3×P(vitória) + 1×P(empate), somados). */
  xPoints: number;
  xPointsPerGame: number;
  /** Pontos reais (retrato oficial quando existe; senão, somados dos jogos). */
  pontos: number;
  /** xPoints − pontos: positivo = devendo; negativo = roubando. */
  xPointsDiff: number;
  /** Gols esperados a favor/contra (totais da temporada) e o saldo. */
  xgFor: number;
  xgAgainst: number;
  xgDiff: number;
  /** Fração dos jogos do time com xG dos DOIS lados (0..1). */
  coberturaXg: number;
};

export type TabelaJustica = {
  linhas: LinhaJustica[];
  jogos: number;
  /** Média de gols por jogo da liga usada no λ (metade para cada lado). */
  leagueGoalAvg: number;
  /** true = a liga não tinha amostra mínima e usou-se o padrão neutro. */
  leagueFallback: boolean;
  /** Cobertura de xG da liga inteira (fração dos jogos com xG dos dois lados). */
  coberturaXg: number;
};

/** Probabilidades 1X2 de um confronto e os pontos esperados de cada lado. */
export function pontosEsperadosDoJogo(lh: number, la: number, rho: number = RHO) {
  let pH = 0;
  let pD = 0;
  let pA = 0;
  let total = 0;
  // Teto adaptativo (mesmo do motor): a tabela de justiça não trunca num ponto
  // diferente do λ que ela está projetando.
  const MAX = gradeMaxPara(lh, la, undefined);
  for (let h = 0; h <= MAX; h += 1) {
    for (let a = 0; a <= MAX; a += 1) {
      const p = poissonPmf(h, lh) * poissonPmf(a, la) * dcTau(h, a, lh, la, rho);
      total += p;
      if (h > a) pH += p;
      else if (h === a) pD += p;
      else pA += p;
    }
  }
  if (!(total > 0)) return { pH: 0, pD: 0, pA: 0, xpHome: 0, xpAway: 0 };
  pH /= total;
  pD /= total;
  pA /= total;
  return { pH, pD, pA, xpHome: 3 * pH + pD, xpAway: 3 * pA + pD };
}

/** Recorte de um time no formato que `teamRates` consome (mais recente primeiro). */
type JogoDoTime = { jogoId: number; home: boolean; gf: number; ga: number; xgF: number | null; xgA: number | null };

function historico(jogos: JogoDoTime[], excluir?: number): HistGame[] {
  const out: HistGame[] = [];
  for (const j of jogos) {
    if (excluir != null && j.jogoId === excluir) continue;
    out.push({
      id: String(j.jogoId),
      date: "",
      league: "",
      home: j.home,
      gf: j.gf,
      ga: j.ga,
      res: j.gf > j.ga ? "V" : j.gf === j.ga ? "E" : "D",
      xgEst: j.xgF,
      oppXgEst: j.xgA,
      xgF: j.xgF,
      xgA: j.xgA,
      xgFonte: j.xgF != null && j.xgA != null ? "api-football" : null,
      corners: null,
      oppCorners: null,
      yellow: null,
      red: null,
      oppYellow: null,
      fouls: null,
      oppFouls: null,
      sot: null,
      oppSot: null,
      shots: null,
      poss: null,
      htGf: null,
      htGa: null,
    });
  }
  return out;
}

/**
 * Monta a tabela de justiça.
 *
 * `jogos` deve vir do mais recente para o mais antigo (é a ordem que o peso de
 * forma do motor espera). Jogos sem os dois times na lista `times` são
 * ignorados — não dá para publicar linha de time que não está na competição.
 */
export function tabelaJustica(opts: {
  jogos: JogoJustica[];
  times: TimeJustica[];
  /** Média de gols por JOGO da liga (mandante + visitante). `null` = padrão neutro. */
  leagueGoalAvg?: number | null;
  rho?: number;
}): TabelaJustica {
  const leagueGoalAvg = opts.leagueGoalAvg != null && opts.leagueGoalAvg > 0 ? opts.leagueGoalAvg : MEDIA_LIGA_TOTAL_PADRAO;
  const leagueFallback = !(opts.leagueGoalAvg != null && opts.leagueGoalAvg > 0);
  const leagueHalf = leagueGoalAvg / 2;
  const rho = opts.rho ?? RHO;

  const nomes = new Map<number, TimeJustica>();
  for (const t of opts.times) nomes.set(t.teamId, t);

  const porTime = new Map<number, JogoDoTime[]>();
  const pontosCalc = new Map<number, number>();
  const jogosValidos: JogoJustica[] = [];
  let comXg = 0;
  for (const j of opts.jogos) {
    if (!nomes.has(j.homeTeamId) || !nomes.has(j.awayTeamId)) continue;
    if (!Number.isFinite(j.homeGoals) || !Number.isFinite(j.awayGoals)) continue;
    jogosValidos.push(j);
    const xgH = j.xgHome != null && Number.isFinite(j.xgHome) ? Number(j.xgHome) : null;
    const xgA = j.xgAway != null && Number.isFinite(j.xgAway) ? Number(j.xgAway) : null;
    if (xgH != null && xgA != null) comXg += 1;
    const add = (teamId: number, home: boolean, gf: number, ga: number, xgF: number | null, xgA_: number | null) => {
      const arr = porTime.get(teamId) ?? [];
      arr.push({ jogoId: j.id, home, gf, ga, xgF, xgA: xgA_ });
      porTime.set(teamId, arr);
      pontosCalc.set(teamId, (pontosCalc.get(teamId) ?? 0) + (gf > ga ? 3 : gf === ga ? 1 : 0));
    };
    add(j.homeTeamId, true, j.homeGoals, j.awayGoals, xgH, xgA);
    add(j.awayTeamId, false, j.awayGoals, j.homeGoals, xgA, xgH);
  }

  type Acc = { jogos: number; xPoints: number; xgFor: number; xgAgainst: number; comXg: number };
  const acc = new Map<number, Acc>();
  /* Jogos que entraram DE FATO no cálculo — o resto foi descartado por falta de
     histórico dos dois lados. É este número que a tela publica. */
  let usados = 0;
  const pegar = (teamId: number): Acc => {
    const a = acc.get(teamId) ?? { jogos: 0, xPoints: 0, xgFor: 0, xgAgainst: 0, comXg: 0 };
    acc.set(teamId, a);
    return a;
  };

  for (const j of jogosValidos) {
    const gH = porTime.get(j.homeTeamId) ?? [];
    const gA = porTime.get(j.awayTeamId) ?? [];
    const aH = teamRates(historico(gH, j.id));
    const aA = teamRates(historico(gA, j.id));
    /* Sem histórico dos dois lados, o jogo não entra: publicar média da liga
       como se fosse força do time é o dado degenerado que a `amostra` recusa. */
    if (aH.games === 0 || aA.games === 0) continue;
    usados += 1;

    const f = forcasRelativas(aH, aA, leagueHalf);
    const lh = clamp(leagueHalf * f.atkH * f.defA * HOME_ADV, LAMBDA_MIN, LAMBDA_MAX);
    const la = clamp(leagueHalf * f.atkA * f.defH * AWAY_ADJ, LAMBDA_MIN, LAMBDA_MAX);
    const { xpHome, xpAway } = pontosEsperadosDoJogo(lh, la, rho);

    const temXg = j.xgHome != null && j.xgAway != null && Number.isFinite(j.xgHome) && Number.isFinite(j.xgAway);
    const ah = pegar(j.homeTeamId);
    ah.jogos += 1;
    ah.xPoints += xpHome;
    ah.xgFor += lh;
    ah.xgAgainst += la;
    if (temXg) ah.comXg += 1;

    const aa = pegar(j.awayTeamId);
    aa.jogos += 1;
    aa.xPoints += xpAway;
    aa.xgFor += la;
    aa.xgAgainst += lh;
    if (temXg) aa.comXg += 1;
  }

  const linhas: Omit<LinhaJustica, "position">[] = [];
  for (const [teamId, a] of acc) {
    const time = nomes.get(teamId);
    if (!time || a.jogos === 0) continue;
    const xPoints = round(a.xPoints, 2);
    const pontos = time.pontos != null && Number.isFinite(time.pontos) ? Number(time.pontos) : pontosCalc.get(teamId) ?? 0;
    linhas.push({
      teamId,
      teamName: time.teamName,
      teamLogo: time.teamLogo ?? null,
      jogos: a.jogos,
      xPoints,
      xPointsPerGame: round(a.xPoints / a.jogos, 2),
      pontos,
      xPointsDiff: round(xPoints - pontos, 2),
      xgFor: round(a.xgFor, 2),
      xgAgainst: round(a.xgAgainst, 2),
      xgDiff: round(a.xgFor - a.xgAgainst, 2),
      coberturaXg: a.jogos ? round(a.comXg / a.jogos, 3) : 0,
    });
  }

  linhas.sort((x, y) => y.xPoints - x.xPoints || y.xgDiff - x.xgDiff || x.teamName.localeCompare(y.teamName));

  return {
    linhas: linhas.map((l, i) => ({ ...l, position: i + 1 })),
    jogos: usados,
    leagueGoalAvg: round(leagueGoalAvg, 3),
    leagueFallback,
    coberturaXg: usados ? round(comXg / usados, 3) : 0,
  };
}
