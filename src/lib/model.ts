import { JANELA_FORMA, JANELA_H2H, ajusteH2H, mediaPonderada, pesoDaPosicao, type AjusteH2H } from "./formaRecente";
import { FORM_JANELA } from "./formWeight";
import { mediaPonderadaComPesos, pesosDeJogo, type OpcoesDecaimento } from "./decay";
import { ajusteDeDesfalques, type AjusteDesfalque, type DesfalqueJogador } from "./desfalqueLambda";
import type { AjusteRotacao } from "./riscoRotacao";
import { ajusteDeFadiga, emMs, type AjusteFadiga } from "./fadigaCalendario";
import { ajusteDeAusencias, type AjusteAusencias, type ElencoDoJogo } from "./ausenciasLambda";
import { ajusteCriacaoDoJogo, type AjusteCriacaoJogo, type CriacaoDoJogo } from "./criacao";
import { xgMedido, type XgFonte } from "./xgCascade";

/**
 * Reexporta o perfil criativo (xAG e passes progressivos do FBref) para que quem
 * chama o motor não precise importar `lib/criacao` só para montar o insumo.
 */
export type { PerfilCriativo, CriacaoDoJogo, AjusteCriacaoJogo } from "./criacao";

/**
 * Estrutura de um jogo do histórico que este motor consome.
 *
 * Fica declarada aqui (em vez de importar `HistGame` de `espn.ts`) de propósito:
 * o módulo é cálculo puro e não deve arrastar a camada de dados/banco junto.
 * `HistGame` do espn é um superconjunto disto, então continua atribuível.
 */
export type HistGame = {
  id: string;
  date: string;
  league: string;
  home: boolean;
  gf: number;
  ga: number;
  res: "V" | "E" | "D";
  xgEst: number | null;
  oppXgEst: number | null;
  xgF?: number | null;
  xgA?: number | null;
  xgFonte?: XgFonte | null;
  corners: number | null;
  oppCorners: number | null;
  yellow: number | null;
  red: number | null;
  oppYellow: number | null;
  /** Vermelhos do adversário — entram no total de cartões do jogo. */
  oppRed?: number | null;
  fouls: number | null;
  oppFouls: number | null;
  sot: number | null;
  oppSot: number | null;
  shots: number | null;
  poss: number | null;
  htGf: number | null;
  htGa: number | null;
  offsides?: number | null;
};

/* ============================================================
   MODELO ESTATÍSTICO PREDITIVO — Poisson com ajuste Dixon-Coles
   Camada de cálculo pura: a IA de texto apenas narra estes números.
   ============================================================ */

export type TeamRates = {
  games: number; gfAvg: number; gaAvg: number; gfHome: number; gaHome: number; gfAway: number; gaAway: number;
  formPts: number; csRate: number; scoredRate: number; weightedGf: number; weightedGa: number;
  /** xG médio ponderado (ataque) e xG sofrido; null quando a fonte não trouxe. */
  xgF: number | null; xgA: number | null;
  /** Fração dos jogos da janela com xG disponível (0..1). */
  xgCoverage: number;
  /** Média de gols já mesclada com xG (50/50 quando há xG; senão só gols). */
  weightedGfXg: number; weightedGaXg: number;
  /** Origem do xG usado no blend (null quando não havia xG). */
  xgFonte: XgFonte | null;
  /** Média de cartões por jogo (time + adversário) e escanteios por jogo. */
  cardsAvg: number | null; cornersAvg: number | null;
};

export function teamRates(games: HistGame[], opcoesDecaimento?: OpcoesDecaimento): TeamRates {
  const n = games.length;
  if (!n) return { games: 0, gfAvg: 0, gaAvg: 0, gfHome: 0, gaHome: 0, gfAway: 0, gaAway: 0, formPts: 0, csRate: 0, scoredRate: 0, weightedGf: 0, weightedGa: 0, xgF: null, xgA: null, xgCoverage: 0, weightedGfXg: 0, weightedGaXg: 0, xgFonte: null, cardsAvg: null, cornersAvg: null };
  const sum = (f: (g: HistGame) => number, arr = games) => arr.reduce((s, g) => s + f(g), 0);
  const home = games.filter((g) => g.home), away = games.filter((g) => !g.home);
  /* DECAIMENTO TEMPORAL (lib/decay): o peso de cada jogo cai pela metade a cada
     `MEIA_VIDA_DIAS` (60) de idade. Amostra toda na mesma data → todos os pesos
     iguais → o resultado é a média aritmética exata de antes. É o que permite
     ligar isso sem mexer em nenhum número já publicado. */
  const pesosTempo = pesosDeJogo(games, opcoesDecaimento);
  // Peso da forma recente: 1.5 nos 3 últimos jogos, 1.0 do 4º ao 7º e 0.5 do
  // 8º ao 10º (janela de 10). Substitui a média chapada da temporada — é o que
  // faz uma sequência de vitórias elevar a chance de marcar. Ver lib/formWeight.
  // O peso final de cada jogo da janela é FORMA × DECAIMENTO: posição na série
  // e idade real do jogo, nessa ordem de prioridade.
  const janela = games.slice(0, FORM_JANELA);
  const pesosJanela = janela.map((_, i) => pesoDaPosicao(i) * (pesosTempo[i] ?? 1));
  const ponderadaGf = mediaPonderadaComPesos(janela.map((g) => g.gf), pesosJanela).media;
  const ponderadaGa = mediaPonderadaComPesos(janela.map((g) => g.ga), pesosJanela).media;
  // xG: média ponderada só sobre os jogos que tinham xG (nunca inventa número).
  const wAvgXg = (vals: (number | null)[]): number | null => mediaPonderadaComPesos(vals, pesosJanela).media;
  // Média de uma série ao longo de TODO o histórico recebido, com decaimento.
  // `casas = null`: estas médias já saíam sem arredondamento e seguem assim.
  const wAvg = (vals: readonly (number | null | undefined)[]): number =>
    mediaPonderadaComPesos(vals, pesosTempo, null).media ?? 0;
  const xgOficial = janela.some((g) => g.xgF != null);
  const xgF = xgOficial ? wAvgXg(janela.map((g) => g.xgF ?? null)) : wAvgXg(janela.map((g) => g.xgEst ?? null));
  const xgA = xgOficial ? wAvgXg(janela.map((g) => g.xgA ?? null)) : wAvgXg(janela.map((g) => g.oppXgEst ?? null));
  /* Rótulo da fonte: a PRIMEIRA fonte medida encontrada na janela é a
     referência (Understat/API-Football/SportMonks); sem nenhuma, o xG
     disponível é o do boxscore da ESPN.
     Antes isto testava só `=== "api-football"`, então um time calibrado pelo
     Understat era rotulado como `espn` — a tela escrevia "Est." para xG medido. */
  const medida = janela.find((g) => xgMedido(g.xgFonte))?.xgFonte ?? null;
  const fonteXg = medida
    ? medida
    : janela.some((g) => g.xgFonte === "espn")
      ? "espn"
      : null;
  const xgFonte: TeamRates["xgFonte"] = xgOficial ? (fonteXg ?? "espn") : xgF != null ? "espn" : null;
  const xgCoverage = janela.length
    ? janela.filter((g) => (xgOficial ? g.xgF != null : g.xgEst != null)).length / janela.length
    : 0;
  const gfBase = ponderadaGf ?? sum((g) => g.gf) / n;
  const gaBase = ponderadaGa ?? sum((g) => g.ga) / n;
  // Cartões (amarelos + vermelhos do time + amarelos + vermelhos do adversário)
  // e escanteios totais por jogo — base das linhas de Over de cartões/escanteios.
  const cardsVals = janela.map((g) =>
    g.yellow == null && g.oppYellow == null && g.red == null && g.oppRed == null
      ? null
      : (g.yellow ?? 0) + (g.red ?? 0) + (g.oppYellow ?? 0) + (g.oppRed ?? 0),
  );
  const cornersVals = janela.map((g) =>
    g.corners == null && g.oppCorners == null ? null : (g.corners ?? 0) + (g.oppCorners ?? 0),
  );
  const cardsAvg = wAvgXg(cardsVals);
  const cornersAvg = wAvgXg(cornersVals);
  /* Mescla gols reais + xG com peso PROPORCIONAL À COBERTURA (S2): com metade
     da janela em xG o peso é o cheio (50%); com 1 jogo em 10, o xG pesa 10%.
     Cobertura cheia reproduz exatamente o 50/50 histórico. */
  const pesoXg = pesoXgDaCobertura(xgCoverage);
  const weightedGfXg = xgF != null && pesoXg > 0 ? +((1 - pesoXg) * gfBase + pesoXg * xgF).toFixed(4) : gfBase;
  const weightedGaXg = xgA != null && pesoXg > 0 ? +((1 - pesoXg) * gaBase + pesoXg * xgA).toFixed(4) : gaBase;
  const pts = sum((g) => (g.res === "V" ? 3 : g.res === "E" ? 1 : 0));
  /* Recortes casa/fora também usam os pesos decaídos, na ordem original de
     `games` — por isso o mapa por índice em vez de um filter (o filter perde a
     correspondência com `pesosTempo`). */
  const lado = (ehCasa: boolean, campo: "gf" | "ga"): number => {
    const vals: number[] = [], pes: number[] = [];
    games.forEach((g, i) => {
      if (g.home !== ehCasa) return;
      vals.push(g[campo]);
      pes.push(pesosTempo[i] ?? 1);
    });
    if (!vals.length) return wAvg(games.map((g) => g[campo]));
    return mediaPonderadaComPesos(vals, pes, null).media ?? 0;
  };
  return {
    games: n, gfAvg: wAvg(games.map((g) => g.gf)), gaAvg: wAvg(games.map((g) => g.ga)),
    gfHome: lado(true, "gf"), gaHome: lado(true, "ga"),
    gfAway: lado(false, "gf"), gaAway: lado(false, "ga"),
    formPts: pts / (3 * n), csRate: games.filter((g) => g.ga === 0).length / n, scoredRate: games.filter((g) => g.gf > 0).length / n,
    weightedGf: gfBase,
    weightedGa: gaBase,
    xgF, xgA, xgCoverage, weightedGfXg, weightedGaXg, xgFonte,
    cardsAvg, cornersAvg,
  };
}

const fact = (n: number): number => (n <= 1 ? 1 : n * fact(n - 1));
// Peso da mescla gols/xG no λ (50% gols reais + 50% xG quando disponível).
export const K_GOALS = 0.5, K_XG = 0.5;

/**
 * Cobertura de xG a partir da qual o blend usa o peso CHEIO de xG (50%).
 *
 * Abaixo disso o peso do xG cai proporcionalmente (`lib/model`, S2 do
 * diagnóstico): com 1 jogo de xG em 10, aquele jogo carregava metade do ataque
 * do time e o λ podia sair 0,64 gol acima do real.
 */
export const COBERTURA_XG_CHEIA = 0.5;

/**
 * Peso do xG no λ em função da cobertura da janela.
 *
 *     peso = K_XG · min(1, cobertura / COBERTURA_XG_CHEIA)
 *
 * Cobertura 100% (ou ≥ 50%) → 0,50, exatamente o blend histórico. Cobertura 10%
 * → 0,10. Cobertura 0 → 0 (e aí o λ é só gols, como quando não há xG).
 */
export function pesoXgDaCobertura(cobertura: number, coberturaCheia = COBERTURA_XG_CHEIA): number {
  const c = Number.isFinite(cobertura) ? Math.min(1, Math.max(0, cobertura)) : 0;
  const cheia = Number.isFinite(coberturaCheia) && coberturaCheia > 0 ? coberturaCheia : COBERTURA_XG_CHEIA;
  return K_XG * Math.min(1, c / cheia);
}
// Mescla DENTRO do λ: 65% da média já mesclada com xG + 35% do recorte do lado
// (casa/fora). São pesos diferentes dos de `teamRates` de propósito.
export const W_BASE_XG = 0.65, W_BASE_LADO = 0.35;
// Jogos "virtuais" da média da liga usados como prior na regressão à média.
export const PRIOR_JOGOS = 4;
// Ajuste de mando aplicado ao λ de cada lado.
export const HOME_ADV = 1.18, AWAY_ADJ = 0.92;

/** Regressão à média: amostra curta fica perto do prior (a média da liga). */
export function shrink(v: number, n: number, prior: number): number {
  return (n * v + PRIOR_JOGOS * prior) / (n + PRIOR_JOGOS);
}

/**
 * Forças de cada lado em relação à média da liga (1,00 = média).
 *
 * Exportada porque os **pilares** da tela de análise precisam abrir exatamente
 * a mesma conta que o λ usa. Se a fórmula mudar aqui, ela muda nos dois lugares
 * — um teste garante que `lambda ≈ leagueHalf × atk × def × mando`.
 */
export function forcasRelativas(rh: TeamRates, ra: TeamRates, leagueHalf: number) {
  const atkH = shrink(W_BASE_XG * rh.weightedGfXg + W_BASE_LADO * rh.gfHome, rh.games, leagueHalf) / leagueHalf;
  const defA = shrink(W_BASE_XG * ra.weightedGaXg + W_BASE_LADO * ra.gaAway, ra.games, leagueHalf) / leagueHalf;
  const atkA = shrink(W_BASE_XG * ra.weightedGfXg + W_BASE_LADO * ra.gfAway, ra.games, leagueHalf) / leagueHalf;
  const defH = shrink(W_BASE_XG * rh.weightedGaXg + W_BASE_LADO * rh.gaHome, rh.games, leagueHalf) / leagueHalf;
  return { atkH, defA, atkA, defH };
}
const pois = (k: number, l: number) => (Math.pow(l, k) * Math.exp(-l)) / fact(k);
/**
 * P(X = k) para X ~ Poisson(λ) — a pmf do motor, exportada.
 *
 * Existe para que quem monta uma grade própria (a tabela de justiça, em
 * `lib/hub/justica.ts`) use a MESMA conta de fatorial daqui em vez de
 * reescrever a fórmula e divergir no último dígito.
 */
export const poissonPmf = pois;
/** P(X > linha) para X ~ Poisson(lambda). */
export function caudaPoisson(linha: number, lambda: number): number {
  if (!(lambda > 0)) return 0;
  const k = Math.floor(linha);
  let c = 0;
  for (let i = 0; i <= k; i++) c += pois(i, lambda);
  return Math.max(0, Math.min(1, 1 - c));
}
const LINHAS_CARTOES = [2.5, 3.5, 4.5, 5.5];
const LINHAS_ESCANTEIOS = [7.5, 8.5, 9.5, 10.5, 11.5];

/** λ e probabilidades de Over para cartões/escanteios, cruzando os dois times. */
function extrasDosTimes(rh: TeamRates, ra: TeamRates): Analysis["extras"] {
  const media = (a: number | null, b: number | null): { lambda: number; sample: number } => {
    const vals = [a, b].filter((v): v is number => v != null && Number.isFinite(v));
    return { lambda: vals.length ? +(vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(2) : 0, sample: vals.length };
  };
  const cards = media(rh.cardsAvg, ra.cardsAvg);
  const corners = media(rh.cornersAvg, ra.cornersAvg);
  return {
    cards: {
      lambda: cards.lambda, sample: cards.sample,
      probs: cards.lambda > 0 ? LINHAS_CARTOES.map((line) => ({ line, over: +caudaPoisson(line, cards.lambda).toFixed(4) })) : [],
    },
    corners: {
      lambda: corners.lambda, sample: corners.sample,
      probs: corners.lambda > 0 ? LINHAS_ESCANTEIOS.map((line) => ({ line, over: +caudaPoisson(line, corners.lambda).toFixed(4) })) : [],
    },
  };
}
/**
 * Correção Dixon-Coles em uso no motor.
 * Exportado para que simulações comparem o valor publicado com o alternativo
 * sem repetir o número à mão (foi assim que a réplica se descolou do motor).
 */
export const RHO = -0.06; // ajuste Dixon-Coles para placares baixos

/**
 * Teto da grade de placares (0..GRADE_MAX em cada lado).
 *
 * Exportado porque qualquer réplica da grade — como `lib/camadas.ts` e os
 * scripts de simulação — precisa truncar no MESMO ponto. Quando um lado usava 7
 * e o motor usava 8, a réplica divergia até 0,8 p.p. em jogos de λ alto: erro
 * silencioso que só aparece em jogo de muitos gols.
 */
export const GRADE_MAX = 8;

/**
 * Piso da grade adaptativa — o antigo teto fixo.
 *
 * A grade NUNCA fica menor que isto: em λ baixo (o caso normal) o resultado é
 * exatamente o de antes, bit a bit.
 */
export const GRADE_MIN = GRADE_MAX;

/**
 * Teto de segurança da grade adaptativa.
 *
 * λ máximo aceito pelo motor é 4,5. Com esse λ, a cauda em 1e-6 é atingida por
 * volta de 17 gols; 40 é folga larga e mantém a grade em 41² = 1681 células —
 * custo irrelevante por jogo e sem risco de laço infinito.
 */
export const GRADE_MAX_TETO = 40;

/**
 * Cauda tolerada na grade: P(X > max) ≤ 1e-6 de cada lado.
 *
 * 1e-6 é uma parte por milhão — três ordens de grandeza abaixo do erro de
 * arredondamento que a probabilidade publicada (4 casas) consegue mostrar.
 */
export const CAUDA_EPS = 1e-6;

/**
 * Teto da grade para um par de λ — cresce até a cauda ser desprezível.
 *
 * Substitui o `GRADE_MAX = 8` fixo, que truncava a cauda em jogo de muitos
 * gols (λ 3,4/2,6 perdia ~0,1 p.p. de over 2,5 e 0,3 p.p. de 1X2). Não usa
 * Monte Carlo de propósito: a grade é determinística e reprodutível, e o
 * truncamento era um erro de 0,1 p.p. — ruído amostral de simulação seria
 * maior que o problema.
 *
 * `eps` só existe para teste/inspeção; o motor chama com o padrão.
 */
export function gradeMaxPara(lambdaHome: number, lambdaAway: number, eps: number = CAUDA_EPS): number {
  const alvo = Number.isFinite(eps) && eps > 0 ? eps : CAUDA_EPS;
  /** Menor `m` com P(X > m) ≤ alvo, para um Poisson(λ). */
  const limite = (lambda: number): number => {
    if (!(lambda > 0) || !Number.isFinite(lambda)) return 0;
    let cdf = Math.exp(-lambda); // P(X ≤ 0)
    let m = 0;
    while (1 - cdf > alvo && m < GRADE_MAX_TETO) {
      m++;
      cdf += pois(m, lambda);
    }
    return m;
  };
  const necessario = Math.max(limite(lambdaHome), limite(lambdaAway));
  return Math.min(GRADE_MAX_TETO, Math.max(GRADE_MIN, necessario));
}

/**
 * Correção Dixon-Coles da célula (x, y) do placar.
 *
 * `rho` é parâmetro para que simulações possam comparar cenários de sinal sem
 * duplicar a fórmula. O motor chama sem o argumento e usa `RHO` — o valor
 * publicado. ATENÇÃO À CONVENÇÃO: com ρ negativo, este formato AUMENTA 0-0 e
 * 1-1 e reduz 1-0/0-1 (empurra o empate para cima).
 */
export function dcTau(x: number, y: number, lh: number, la: number, rho: number = RHO) {
  if (x === 0 && y === 0) return 1 - lh * la * rho;
  if (x === 0 && y === 1) return 1 + lh * rho;
  if (x === 1 && y === 0) return 1 + la * rho;
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}

export type Analysis = {
  status: "ok" | "dados_insuficientes";
  model_type: "dc-poisson-1.0" | "fallback_simples" | "nenhum";
  sample: { home: number; away: number; leagueAvg: number | null };
  lambdaHome: number; lambdaAway: number;
  /** xG médio usado por cada time (null quando a fonte não trouxe) + cobertura. */
  xg: { home: number | null; away: number | null; coverage: number; fonte: XgFonte | null };
  /** Mercados extras (Poisson sobre as médias dos últimos 10): cartões e escanteios. */
  extras: {
    cards: { lambda: number; probs: { line: number; over: number }[]; sample: number };
    corners: { lambda: number; probs: { line: number; over: number }[]; sample: number };
  };
  probs: { home: number; draw: number; away: number; over05: number; over15: number; over25: number; under25: number; btts: number; homeScore: number; awayScore: number; cleanSheetHome: number; cleanSheetAway: number } | null;
  topScores: { score: string; p: number }[];
  confidence: "alta" | "média" | "baixa";
  factors: string[];
  /** Cruzamento do H2H (últimos 7) com a expectativa dos últimos 10 jogos. */
  h2hAjuste: AjusteH2H | null;
  /**
   * Ajuste de desfalques sobre o λ de ataque (`null` = nenhum desfalque publicado).
   * Fica no resultado para a tela poder abrir a conta, do mesmo jeito que o H2H.
   */
  desfalques: AjusteDesfalque | null;
  /**
   * Risco de rotação (trap game) que o motor aplicou ao λ de ataque.
   * `null` = nenhum dos dois lados tem jogo decisivo no calendário.
   */
  rotacao: AjusteRotacao | null;
  /**
   * Fator Fadiga (descanso curto entre jogos) que o motor aplicou ao λ.
   * `null` = nenhum dos dois lados jogou há menos de 4 dias (ou sem data).
   */
  fadiga: AjusteFadiga | null;
  /**
   * Impacto da escalação (artilheiro fora do XI / goleiro titular fora) no λ.
   * `null` = escalação não publicada ou ninguém relevante fora.
   */
  ausencias: AjusteAusencias | null;
  /**
   * Ajuste de CRIAÇÃO (xAG + passes progressivos do FBref) no xG estimado.
   * `null` = nenhum dos dois lados trouxe perfil criativo.
   */
  criacao: AjusteCriacaoJogo | null;
  rates: { home: TeamRates; away: TeamRates };
  narrative: { resumo: string; mandante: string; visitante: string; decisivos: string[]; cenarios: string[]; conclusao: string; alerta: string | null; mercados: string[] };
  updatedAt: string;
};

/**
 * Par de mando da liga medido (`lib/parametrosLiga`).
 *
 * Só os MULTIPLICADORES entram por aqui: o nível de gols da liga continua
 * entrando pelo argumento `leagueAvgGoals` do `runModel` (uma fonte só para
 * cada coisa). Sem este objeto, o motor usa `HOME_ADV`/`AWAY_ADJ` como sempre.
 */
export type MandoDaLiga = { mandoCasa?: number | null; mandoFora?: number | null };

/** Insumos opcionais do motor: escalação publicada e data do jogo. */
export type ComplementoModelo = {
  /** Escalação do jogo (hub_lineup_player) + gols/minutos da temporada. */
  escalacao?: ElencoDoJogo | null;
  /**
   * Par de mando medido da liga (P1). Opcional: sem ele nada muda — quem chama
   * sem parâmetros continua com 1,18/0,92 fixos.
   */
  liga?: MandoDaLiga | null;
  /**
   * Data do jogo analisado — referência do descanso no Fator Fadiga.
   * Sem ela, vale `opcoesDecaimento.agora` e, em último caso, o relógio.
   */
  dataJogo?: string | Date | null;
  /**
   * Perfil criativo de cada lado (xAG e passes progressivos por 90, do FBref).
   * Opcional: sem ele o xG estimado não é tocado — fator 1,00 e nenhum aviso.
   * O efeito é limitado a ±6% (`lib/criacao`), porque criar chance é evidência
   * fraca de gol futuro se comparada ao próprio xG/finalização.
   */
  criacao?: CriacaoDoJogo | null;
};

/**
 * Executa o motor estatístico preditivo puro (Poisson + ajuste Dixon-Coles) para uma partida.
 *
 * ## Arquitetura do cálculo
 * 1. **Taxas base (`teamRates`):** resume o histórico de cada equipe com peso por posição
 *    na janela recente (`FORM_JANELA`), decaimento temporal exponencial e blend gols/xG
 *    proporcional à cobertura de xG (até 50/50 quando cobertura >= `COBERTURA_XG_CHEIA`).
 *    Se qualquer lado tiver 0 jogos, interrompe cedo com `status: "dados_insuficientes"`.
 * 2. **Expectativa inicial (`lambdaHome`, `lambdaAway`):**
 *    - **Modo completo (`>= 5` jogos em ambos os lados, `dc-poisson-1.0`):** calcula forças
 *      relativas (`forcasRelativas`) combinando 65% da taxa geral mesclada com xG e 35% do
 *      recorte casa/fora, com regressão à média (`shrink`, `PRIOR_JOGOS = 4`) e fatores de
 *      mando (`complemento.liga` ou padrão `1.18` / `0.92`).
 *    - **Modo reduzido (`< 5` jogos em algum lado, `fallback_simples`):** usa média simples
 *      cruzada entre ataque e defesa adversária multiplicada pelo mando.
 * 3. **Camadas contextuais sobre os λ (em sequência, antes da grade):**
 *    `H2H (últimos 7)` -> `Desfalques (sidelined)` -> `Risco de rotação` ->
 *    `Fator Fadiga (< 4 dias de descanso)` -> `Ausências na escalação (XI)` -> `Criação (xAG/passes)`.
 *    Ajustar os λ antes da matriz garante coerência entre todos os mercados derivados.
 * 4. **Grade adaptativa e probabilidades:** dimensiona o teto via `gradeMaxPara`
 *    (`GRADE_MIN = 8` até `GRADE_MAX_TETO = 40`, cauda `<= 1e-6`), multiplica as PMFs de
 *    Poisson (`pois(x, lh) * pois(y, la)`), aplica `dcTau` (`RHO = -0.06`, exceto no fallback),
 *    normaliza pelo total da grade e deriva 1X2, linhas de gols, BTTS, clean sheets, placares
 *    mais prováveis, mercados extras (cartões/escanteios) e narrativa textual.
 *
 * @param homeName - Nome do time mandante (usado nos textos, fatores e match de fadiga/escalação).
 * @param awayName - Nome do time visitante.
 * @param homeGames - Histórico recente de jogos do mandante (preferencialmente do mais recente ao mais antigo).
 * @param awayGames - Histórico recente de jogos do visitante.
 * @param [leagueAvgGoals=2.65] - Média total de gols por jogo da liga (dividida por 2 para formar `leagueHalf`).
 * @param [h2h] - Confrontos diretos recentes; espera `{ games }` onde cada item tem `homeScore` e `awayScore` (usa até `JANELA_H2H = 7`).
 * @param [desfalques] - Lista de jogadores ausentes publicados (`role = sidelined`) para ajuste proporcional do ataque. Quando omitida/nula, aplica fator `1.00`.
 * @param [opcoesDecaimento] - Configuração de referência temporal (`agora` e `meiaVidaDias`) passada a `teamRates` e usada como fallback de data no Fator Fadiga.
 * @param [rotacao] - Ajuste pré-calculado de risco de rotação ("trap game") por proximidade de jogo decisivo.
 * @param [complemento] - Insumos opcionais do último quilômetro:
 * @param [complemento.escalacao] - Elenco publicado (`casa`/`fora`) com `role`, `posicao` e `gols`; evita dupla contagem de jogadores já descontados em `desfalques`.
 * @param [complemento.liga] - Multiplicadores medidos da liga (`mandoCasa`, `mandoFora`); quando ausentes ou inválidos, usa `HOME_ADV` (`1.18`) e `AWAY_ADJ` (`0.92`).
 * @param [complemento.dataJogo] - Data/hora da partida analisada, usada como referência de descanso no Fator Fadiga.
 * @param [complemento.criacao] - Perfil criativo (`xAG` e passes progressivos do FBref) de ambos os lados (efeito limitado a ±6%).
 *
 * @returns {Analysis} Objeto completo da análise preditiva:
 * - `status`: `"ok"` ou `"dados_insuficientes"` (quando um dos times tem 0 jogos).
 * - `model_type`: `"dc-poisson-1.0"`, `"fallback_simples"` (`< 5` jogos) ou `"nenhum"`.
 * - `sample`: `{ home, away, leagueAvg }` com o tamanho das amostras e média da liga usada.
 * - `lambdaHome` / `lambdaAway`: Expectativas finais de gols (já ajustadas pelas camadas) arredondadas a 2 casas.
 * - `xg`: `{ home, away, coverage, fonte }` com xG médio ponderado, menor cobertura entre os lados e origem do xG.
 * - `extras`: `{ cards, corners }` com `lambda`, `sample` e probabilidades `over` nas linhas configuradas.
 * - `probs`: Probabilidades normalizadas (`0..1`, 4 casas) de `home`, `draw`, `away`, `over05`, `over15`, `over25`, `under25`, `btts`, `homeScore`, `awayScore`, `cleanSheetHome`, `cleanSheetAway`, ou `null` sem dados.
 * - `topScores`: Os 6 placares exatos mais prováveis (`{ score: "x-y", p }` com `p` em `%`, 1 casa decimal).
 * - `confidence`: `"alta"` (`minSample >= 8`), `"média"` (`5..7`) ou `"baixa"` (fallback / sem dados).
 * - `factors`: Lista de frases objetivas resumindo métricas e ajustes aplicados.
 * - `h2hAjuste`, `desfalques`, `rotacao`, `fadiga`, `ausencias`, `criacao`: Detalhamento auditável de cada ajuste aplicado (ou `null` quando inativo/sem impacto).
 * - `rates`: `{ home, away }` com as métricas completas calculadas por `teamRates`.
 * - `narrative`: Textos prontos para UI (`resumo`, `mandante`, `visitante`, `decisivos`, `cenarios`, `conclusao`, `alerta`, `mercados`).
 * - `updatedAt`: Timestamp ISO-8601 da execução do modelo.
 */
export function runModel(
  homeName: string,
  awayName: string,
  homeGames: HistGame[],
  awayGames: HistGame[],
  leagueAvgGoals = 2.65,
  h2h?: { games: any[] },
  /**
   * Desfalques publicados (role = sidelined). Opcional de propósito: quem chama
   * sem lista continua com o comportamento anterior, fator 1,00 e sem aviso.
   */
  desfalques?: DesfalqueJogador[] | null,
  /**
   * Relógio e meia-vida do decaimento temporal (lib/decay). Opcional: quem
   * chama sem nada usa o agora e `MEIA_VIDA_DIAS` (60). Passar `agora` fixo é
   * o que torna o resultado reprodutível em teste e em relatório.
   */
  opcoesDecaimento?: OpcoesDecaimento,
  /**
   * Risco de rotação (lib/riscoRotacao). Opcional pelo mesmo motivo dos
   * desfalques: quem chama sem ele continua com o comportamento anterior,
   * fator 1,00 e nenhum aviso.
   */
  rotacao?: AjusteRotacao | null,
  /**
   * Insumos do último quilômetro (Fator Fadiga e impacto da escalação).
   * Opcional: sem ele o motor segue exatamente como antes — fator 1,00 nos
   * dois lados e nenhum aviso novo.
   */
  complemento?: ComplementoModelo | null,
): Analysis {
  const rh = teamRates(homeGames, opcoesDecaimento), ra = teamRates(awayGames, opcoesDecaimento);
  const base: Analysis = {
    status: "dados_insuficientes", model_type: "nenhum", sample: { home: rh.games, away: ra.games, leagueAvg: leagueAvgGoals },
    lambdaHome: 0, lambdaAway: 0, xg: { home: null, away: null, coverage: 0, fonte: null }, extras: { cards: { lambda: 0, probs: [], sample: 0 }, corners: { lambda: 0, probs: [], sample: 0 } }, probs: null, topScores: [], confidence: "baixa", factors: [], h2hAjuste: null, desfalques: null, rotacao: null, fadiga: null, ausencias: null, criacao: null,
    rates: { home: rh, away: ra },
    narrative: { resumo: "Análise em processamento. O histórico recente deste confronto ainda está sendo indexado pelo modelo.", mandante: "", visitante: "", decisivos: [], cenarios: [], conclusao: "", alerta: null, mercados: [] },
    updatedAt: new Date().toISOString(),
  };
  if (rh.games === 0 || ra.games === 0) return base;

  const fallback = rh.games < 5 || ra.games < 5;
  const leagueHalf = leagueAvgGoals / 2;
  /* Mando medido da liga (lib/parametrosLiga). O par é reconstruído com a
     mesma soma do prior, então isto muda o REPARTO casa/fora, nunca o nível
     de gols — esse vem de `leagueAvgGoals`. Sem parâmetros, 1,18/0,92. */
  const mandoCasa = Number.isFinite(Number(complemento?.liga?.mandoCasa)) && Number(complemento?.liga?.mandoCasa) > 0
    ? Number(complemento?.liga?.mandoCasa)
    : HOME_ADV;
  const mandoFora = Number.isFinite(Number(complemento?.liga?.mandoFora)) && Number(complemento?.liga?.mandoFora) > 0
    ? Number(complemento?.liga?.mandoFora)
    : AWAY_ADJ;
  // Força relativa à média da liga, com regressão à média para amostras pequenas
  const { atkH, defA, atkA, defH } = forcasRelativas(rh, ra, leagueHalf);
  let lh = Math.max(0.15, Math.min(4.5, leagueHalf * atkH * defA * mandoCasa));
  let la = Math.max(0.12, Math.min(4.2, leagueHalf * atkA * defH * mandoFora));
  if (fallback) { lh = Math.max(0.2, (rh.gfAvg + ra.gaAvg) / 2 * mandoCasa); la = Math.max(0.15, (ra.gfAvg + rh.gaAvg) / 2 * mandoFora); }

  /* ---------- Cruzamento com o H2H (últimos 7 confrontos) ----------
     O histórico recente diz uma coisa; o confronto direto pode dizer outra.
     Quando são 0x0 e 1x0 sempre, o total esperado tem que cair — mas o H2H
     corrige, não manda: o fator é limitado a -15%/+10% (lib/formaRecente). */
  const h2hTotais = (h2h?.games ?? [])
    .slice(0, JANELA_H2H)
    .map((g: any) => Number(g?.homeScore ?? 0) + Number(g?.awayScore ?? 0))
    .filter((v) => Number.isFinite(v));
  const h2hMedia = h2hTotais.length ? mediaPonderada(h2hTotais).media : null;
  const h2hAjuste = ajusteH2H(h2hMedia, +(lh + la).toFixed(2), h2hTotais.length);
  if (h2hAjuste.aplicado) {
    lh = Math.max(0.1, lh * h2hAjuste.fator);
    la = Math.max(0.1, la * h2hAjuste.fator);
  }

  /* ---------- Desfalques publicados (quem não joga) ----------
     O peso do desfalque entra DEPOIS do H2H e ANTES da grade: o λ que gera a
     grade de placares já é o λ com o time desfalcado, então toda probabilidade
     publicada (1X2, over, btts, placar) sai coerente com essa informação.
     A conta mora em `lib/desfalqueLambda` (pura, testada à parte). */
  const ajusteDesfalque = ajusteDeDesfalques(desfalques);
  const temDesfalque = ajusteDesfalque.fatorCasa < 1 || ajusteDesfalque.fatorFora < 1;
  if (temDesfalque) {
    lh = Math.max(0.1, Math.min(4.5, lh * ajusteDesfalque.fatorCasa));
    la = Math.max(0.1, Math.min(4.2, la * ajusteDesfalque.fatorFora));
  }

  /* ---------- Risco de rotação (trap game) ----------
     Time com jogo decisivo em 2–4 dias entra misto. O mercado continua pagando
     o favorito; o modelo não deve fazer o mesmo. O fator é limitado a −18% e
     mexe SÓ no ataque do lado que rotaciona (lib/riscoRotacao). Entra depois do
     H2H e dos desfalques para a grade já nascer com o λ ajustado. */
  const rotacaoAjuste = rotacao && (rotacao.fatorCasa < 1 || rotacao.fatorFora < 1) ? rotacao : null;
  if (rotacaoAjuste) {
    lh = Math.max(0.1, Math.min(4.5, lh * rotacaoAjuste.fatorCasa));
    la = Math.max(0.1, Math.min(4.2, la * rotacaoAjuste.fatorFora));
  }

  /* ---------- Fator Fadiga (descanso curto) ----------
     Menos de 4 dias desde o último jogo: o próprio ataque cai 5% e a defesa
     cede 5% a mais ao adversário. Entra depois da rotação e ANTES da grade,
     pelo mesmo motivo dos outros ajustes: toda probabilidade publicada tem que
     sair coerente com o λ final. A conta mora em `lib/fadigaCalendario`. */
  const referenciaFadiga =
    emMs(complemento?.dataJogo) != null
      ? complemento!.dataJogo!
      : emMs(opcoesDecaimento?.agora) != null
        ? opcoesDecaimento!.agora!
        : Date.now();
  const referenciaMs = emMs(referenciaFadiga);
  const ajusteFadiga = ajusteDeFadiga(
    { time: homeName, ultimoJogo: ultimaData(homeGames, referenciaMs) },
    { time: awayName, ultimoJogo: ultimaData(awayGames, referenciaMs) },
    referenciaFadiga,
  );
  if (ajusteFadiga.aplicado) {
    lh = Math.max(0.1, Math.min(4.5, lh * ajusteFadiga.fatorCasa));
    la = Math.max(0.1, Math.min(4.2, la * ajusteFadiga.fatorFora));
  }

  /* ---------- Impacto da escalação (ausências) ----------
     Artilheiro fora do XI derruba o ataque em 15%; goleiro titular fora sobe
     o λ do adversário em 10%. Só roda quando o fornecedor publicou a escalação
     — sem XI, `ajusteDeAusencias` devolve fator 1,00 e nenhum aviso.
     Os nomes que o `desfalqueLambda` já descontou são passados adiante para o
     mesmo jogador não perder 15% em cima do desconto proporcional. */
  const ajusteAusencias = complemento?.escalacao
    ? ajusteDeAusencias(complemento.escalacao, {
        timeCasa: homeName,
        timeFora: awayName,
        jaDescontadosCasa: ajusteDesfalque.impactos.filter((i) => i.lado === "casa").map((i) => i.jogador),
        jaDescontadosFora: ajusteDesfalque.impactos.filter((i) => i.lado === "fora").map((i) => i.jogador),
      })
    : null;
  if (ajusteAusencias?.aplicado) {
    lh = Math.max(0.1, Math.min(4.5, lh * ajusteAusencias.fatorCasa));
    la = Math.max(0.1, Math.min(4.2, la * ajusteAusencias.fatorFora));
  }

  /* ---------- Criação: xAG + passes progressivos (FBref/Opta) ----------
     Criar chance esperada (xAG) e levar a bola ao terço final (passes
     progressivos) é evidência de que o ataque produz — mas é evidência FRACA
     perto do próprio xG/finalização, que já está no λ. Por isso o fator é
     limitado a ±6% e entra como o ÚLTIMO ajuste antes da grade: o λ publicado
     já sai com ele, e a grade inteira sai coerente. Sem perfil criativo dos
     dois lados, fator 1,00 e nenhum aviso — igual às outras camadas opcionais.
     A conta mora em `lib/criacao`. */
  const criacaoAjuste = ajusteCriacaoDoJogo(complemento?.criacao);
  if (criacaoAjuste.aplicado) {
    lh = Math.max(0.1, Math.min(4.5, lh * criacaoAjuste.fatorCasa));
    la = Math.max(0.1, Math.min(4.2, la * criacaoAjuste.fatorFora));
  }

  /* Grade adaptativa: em λ baixo é 8 (o de sempre); em jogo de muitos gols
     cresce até a cauda virar desprezível, em vez de truncar. */
  const MAX = gradeMaxPara(lh, la);
  let pH = 0, pD = 0, pA = 0, total = 0;
  const grid: { score: string; p: number; x: number; y: number }[] = [];
  for (let x = 0; x <= MAX; x++) for (let y = 0; y <= MAX; y++) {
    let p = pois(x, lh) * pois(y, la);
    if (!fallback) p *= dcTau(x, y, lh, la);
    p = Math.max(0, p);
    total += p;
    grid.push({ score: `${x}-${y}`, p, x, y });
    if (x > y) pH += p; else if (x === y) pD += p; else pA += p;
  }
  pH /= total; pD /= total; pA /= total;
  const pOver = (line: number) => grid.filter((g) => g.x + g.y > line).reduce((s, g) => s + g.p, 0) / total;
  const btts = grid.filter((g) => g.x > 0 && g.y > 0).reduce((s, g) => s + g.p, 0) / total;
  const homeScores = grid.filter((g) => g.x > 0).reduce((s, g) => s + g.p, 0) / total;
  const awayScores = grid.filter((g) => g.y > 0).reduce((s, g) => s + g.p, 0) / total;
  const csHome = grid.filter((g) => g.y === 0).reduce((s, g) => s + g.p, 0) / total;
  const csAway = grid.filter((g) => g.x === 0).reduce((s, g) => s + g.p, 0) / total;
  const top = grid.sort((a, b) => b.p - a.p).slice(0, 6).map((g) => ({ score: g.score, p: +(g.p / total * 100).toFixed(1) }));

  const minSample = Math.min(rh.games, ra.games);
  const confidence: Analysis["confidence"] = fallback ? "baixa" : minSample >= 8 ? "alta" : "média";
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const f1 = (v: number) => v.toFixed(2);

  const factors: string[] = [
    `${homeName} marcou em ${pct(rh.scoredRate)} dos últimos ${rh.games} jogos (média ${f1(rh.gfAvg)} gols, ${f1(rh.gfHome)} em casa).`,
    `${awayName} sofreu média de ${f1(ra.gaAvg)} gols (${f1(ra.gaAway)} fora) e manteve ${pct(ra.csRate)} de clean sheets.`,
    `Aproveitamento recente: ${homeName} ${pct(rh.formPts)} × ${awayName} ${pct(ra.formPts)}.`,
  ];
  if (h2hAjuste.aplicado) factors.push(h2hAjuste.texto);
  else if (h2h?.games?.length) factors.push(`${h2hAjuste.texto} (${h2h.games.length} confrontos no histórico).`);
  if (temDesfalque) factors.push(ajusteDesfalque.aviso ?? "Desfalques ajustaram o ataque.");
  if (rotacaoAjuste) factors.push(rotacaoAjuste.aviso ?? "Risco de rotação ajustou o ataque.");
  if (ajusteFadiga.aplicado) factors.push(ajusteFadiga.aviso ?? "Fator Fadiga ajustou o λ.");
  if (ajusteAusencias?.aviso) factors.push(ajusteAusencias.aviso);
  if (criacaoAjuste.aviso) factors.push(criacaoAjuste.aviso);

  const fav = pH >= pD && pH >= pA ? "home" : pA >= pD ? "away" : "draw";
  const avgCornersH = avg(homeGames.map((g) => g.corners)), avgCornersA = avg(awayGames.map((g) => g.corners));
  const avgFoulsH = avg(homeGames.map((g) => g.fouls)), avgFoulsA = avg(awayGames.map((g) => g.fouls));
  const mercados: string[] = [];
  const overHits = homeGames.filter((g) => g.gf + g.ga > 2.5).length;
  if (homeGames.length >= 5) mercados.push(`Over 2.5 gols ocorreu em ${overHits}/${homeGames.length} jogos recentes do ${homeName}.`);
  if (avgCornersH != null && avgCornersA != null) mercados.push(`Escanteios: média somada de ${(avgCornersH + avgCornersA).toFixed(1)}/jogo (${homeName} ${avgCornersH.toFixed(1)} + ${awayName} ${avgCornersA.toFixed(1)}).`);
  if (avgFoulsH != null && avgFoulsA != null) mercados.push(`Faltas: ${(avgFoulsH + avgFoulsA).toFixed(1)} por jogo somando as duas equipes.`);

  const narrative = {
    resumo: `${homeName} (${fmtForm(homeGames)}) recebe ${awayName} (${fmtForm(awayGames)}). O modelo ${fallback ? "simplificado" : "Dixon-Coles/Poisson"} projeta ${f1(lh)} gols esperados para o mandante e ${f1(la)} para o visitante, com base nos últimos ${Math.min(rh.games, JANELA_FORMA)} e ${Math.min(ra.games, JANELA_FORMA)} jogos, com peso maior para os 3 mais recentes, e no mando de campo.`,
    mandante: `${homeName}: ataque de ${f1(rh.gfHome)} gols/jogo em casa, defesa sofrendo ${f1(rh.gaHome)}. Marcou em ${pct(rh.scoredRate)} dos jogos e venceu ${homeGames.filter((g) => g.res === "V").length} dos últimos ${rh.games}.`,
    visitante: `${awayName}: ${f1(ra.gfAway)} gols/jogo fora, sofrendo ${f1(ra.gaAway)}. Clean sheets em ${pct(ra.csRate)} da amostra; venceu ${awayGames.filter((g) => g.res === "V").length} dos últimos ${ra.games}.`,
    decisivos: factors,
    cenarios: [
      `Vitória do ${homeName} (${pct(pH)}): cenário em que o mando de campo e o ataque de ${f1(rh.gfHome)} gols em casa prevalecem.`,
      `Empate (${pct(pD)}): jogo equilibrado, provável se ${awayName} repetir a solidez defensiva de ${f1(ra.gaAway)} gols sofridos fora.`,
      `Vitória do ${awayName} (${pct(pA)}): visitante cresce se explorar a média de ${f1(rh.gaHome)} gols sofridos pelo mandante em casa.`,
    ],
    conclusao: `Cenário mais provável: ${fav === "home" ? `vitória do ${homeName}` : fav === "away" ? `vitória do ${awayName}` : "empate"} (${pct(Math.max(pH, pD, pA))}). Probabilidade estimada, não garantia — o futebol mantém ~${pct(1 - Math.max(pH, pD, pA))} de chance para os demais desfechos.`,
    alerta: fallback ? `Atenção: amostra reduzida (${rh.games} e ${ra.games} jogos). Modelo simplificado ativo — confiabilidade baixa.` : minSample < 8 ? `Amostra moderada (${minSample} jogos mínimos) — confiabilidade média.` : null,
    mercados,
  };

  return {
    status: "ok", model_type: fallback ? "fallback_simples" : "dc-poisson-1.0",
    sample: { home: rh.games, away: ra.games, leagueAvg: leagueAvgGoals },
    h2hAjuste,
    desfalques: temDesfalque ? ajusteDesfalque : null,
    rotacao: rotacaoAjuste,
    fadiga: ajusteFadiga.aplicado ? ajusteFadiga : null,
    ausencias: ajusteAusencias?.avisos.length ? ajusteAusencias : null,
    criacao: criacaoAjuste.aplicado ? criacaoAjuste : null,
    lambdaHome: +lh.toFixed(2), lambdaAway: +la.toFixed(2),
    xg: {
      home: rh.xgF,
      away: ra.xgF,
      coverage: Math.min(rh.xgCoverage, ra.xgCoverage),
      /* Só anuncia a fonte medida quando os DOIS lados são medidos; se um lado
         caiu para a estimativa da ESPN, o jogo inteiro conta como estimado. */
      fonte:
        xgMedido(rh.xgFonte) && xgMedido(ra.xgFonte)
          ? (rh.xgFonte as XgFonte)
          : (rh.xgFonte ?? ra.xgFonte),
    },
    probs: { home: +pH.toFixed(4), draw: +pD.toFixed(4), away: +pA.toFixed(4), over05: +pOver(0.5).toFixed(4), over15: +pOver(1.5).toFixed(4), over25: +pOver(2.5).toFixed(4), under25: +pOver(2.5) <= 1 ? +(1 - pOver(2.5)).toFixed(4) : 0, btts: +btts.toFixed(4), homeScore: +homeScores.toFixed(4), awayScore: +awayScores.toFixed(4), cleanSheetHome: +csHome.toFixed(4), cleanSheetAway: +csAway.toFixed(4) },
    topScores: top, confidence, factors, rates: { home: rh, away: ra },
    extras: extrasDosTimes(rh, ra), narrative, updatedAt: new Date().toISOString(),
  };
}

/**
 * Data do jogo mais recente da amostra anterior à referência — referência do Fator Fadiga.
 *
 * Não confia na ordem do array: pega o maior timestamp válido estritamente
 * anterior à partida analisada (`referenciaMs`), evitando que um jogo futuro
 * mascare o último jogo real. Histórico sem data válida devolve `null`.
 */
function ultimaData(games: HistGame[], referenciaMs: number | null): string | null {
  let melhor = -Infinity;
  let data: string | null = null;
  for (const g of games) {
    const t = emMs(g?.date);
    if (t == null) continue;
    if (referenciaMs != null && t >= referenciaMs) continue;
    if (t > melhor) {
      melhor = t;
      data = g.date;
    }
  }
  return data;
}

function avg(arr: (number | null)[]): number | null {
  const v = arr.filter((x): x is number => x != null);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}
function fmtForm(games: HistGame[]) {
  const s = games.slice(0, 5).map((g) => g.res).join("");
  return s ? `forma ${s}` : "sem histórico";
}