/**
 * PAINEL DE CAMADAS — cinco leituras independentes do mesmo jogo.
 *
 * Módulo PURO (sem banco, sem rede, sem `next`): recebe o histórico dos dois
 * times e as odds da Pinnacle, e devolve cinco distribuições 1X2 calculadas por
 * caminhos DIFERENTES. A média delas é o consenso publicado.
 *
 * ## Por que camadas, e não cinco LLMs
 *
 * O ScoreGPT (recon em `reports/`) roda cinco modelos de linguagem, cada um
 * cego para a resposta do outro, e publica a média das probabilidades como
 * consenso. A mecânica que dá valor ao produto é a **independência das
 * leituras**, não o fato de serem LLMs: quando cinco caminhos discordam, a
 * discordância é informação; quando todos concordam, o palpite é mais firme.
 *
 * Aqui os cinco caminhos são os que já sabemos calcular — e cada um enxerga um
 * pedaço diferente do jogo:
 *
 *  1. `poisson`  — Poisson clássico sobre gols, com recorte de mando (casa
 *                  ataca contra defesa visitante). É a leitura mais crua.
 *  2. `dixon`    — o motor oficial (`runModel`): gols + xG mesclados, recorte
 *                  de lado, regressão à média, ajuste Dixon-Coles de placar
 *                  baixo e correção de H2H. É a camada de referência.
 *  3. `xg`       — só xG. Ignora gols e placar: mede criação de chance.
 *  4. `forma`    — só os últimos 5 jogos, sem recorte de mando. Mede o time
 *                  agora, não a temporada.
 *  5. `mercado`  — a probabilidade implícita da Pinnacle, sem overround. É a
 *                  leitura de quem arrisca dinheiro.
 *
 * ## O que este módulo NÃO faz
 *
 *  • Não inventa camada que não tem dado: sem xG, a camada `xg` volta
 *    `disponivel: false` com o motivo, e o consenso é calculado sobre as que
 *    existem (`apontam` / `total` refletem isso — "4 de 4", nunca "4 de 5").
 *  • Não trata concordância como probabilidade. `apontam` é uma CONTAGEM de
 *    camadas, o mesmo aviso que o ScoreGPT publica na página de partida.
 *  • Não escolhe camada "vencedora" nem pondera por desempenho passado: peso
 *    igual, como no consenso deles. Ponderação por acerto histórico exigiria
 *    amostra por camada que ainda não temos — e seria fácil de ajustar no
 *    passado (overfitting retroativo).
 */

import {
  HOME_ADV,
  AWAY_ADJ,
  dcTau,
  gradeMaxPara,
  shrink,
  teamRates,
  type HistGame,
  type TeamRates,
} from "./model";
import { desvigar, type OddsMercado } from "./valueBet";

/* ------------------------------------------------------------------ */
/* Tipos                                                              */
/* ------------------------------------------------------------------ */

export type Lado = "home" | "draw" | "away";

export type CamadaKey = "poisson" | "dixon" | "xg" | "forma" | "mercado";

/** Distribuição 1X2 normalizada (soma 1). */
export type Distribuicao1X2 = { home: number; draw: number; away: number };

export type Camada = {
  key: CamadaKey;
  /** Sigla curta para o selo ("P", "DC", "xG", "F", "M"). */
  sigla: string;
  rotulo: string;
  /** O que esta camada olha — uma linha, sem jargão. */
  descricao: string;
  disponivel: boolean;
  /** Por que não entrou no consenso. `null` quando entrou. */
  motivo: string | null;
  probs: Distribuicao1X2 | null;
  /** Lado que ESTA camada aponta sozinha. */
  pick: Lado | null;
  /** λ de gols usado (null na camada de mercado, que não passa por gols). */
  lambda: { home: number; away: number } | null;
  /** Jogos usados por lado (o mercado não usa histórico). */
  amostra: { home: number; away: number };
};

export type Consenso = {
  status: "ok" | "dados_insuficientes";
  /** Média das camadas disponíveis, renormalizada. */
  probs: Distribuicao1X2;
  pick: Lado;
  /** Probabilidade média do lado escolhido (0..1) — é a "confiança" do painel. */
  confianca: number;
  /** Quantas camadas apontam o lado do consenso. */
  apontam: number;
  /** Quantas camadas entraram no consenso. */
  total: number;
  /** Selo pronto para a tela: "4 de 5 camadas apontam Flamengo". */
  selo: string;
  /**
   * Espalhamento (pontos percentuais) entre a camada mais e a menos confiante
   * no lado escolhido. Alto = as camadas concordam no lado, mas não na força.
   */
  divergencia: number;
  /**
   * Força mínima e máxima que as camadas dão ao lado escolhido (0..1).
   * Calculado aqui, e não derivado na tela: "de X a Y" tem que ser o que as
   * camadas realmente disseram, não uma simetria em torno da média.
   */
  faixaForca: { min: number; max: number };
  /**
   * Pior caso para o consenso: a camada que mais aponta o lado OPOSTO e com
   * que força. Alimenta a frase "o risco do painel é X (mercado, 41%)".
   */
  oposicao: { camada: CamadaKey; rotulo: string; lado: Lado; prob: number } | null;
};

export type PainelCamadas = {
  camadas: Camada[];
  consenso: Consenso;
};

/** Mínimo de jogos por time para uma camada de histórico valer. */
export const MIN_AMOSTRA_CAMADA = 5;

/** Mínimo de camadas disponíveis para publicar consenso. */
export const MIN_CAMADAS_CONSENSO = 3;

/** Janela da camada de forma. */
export const JANELA_FORMA_CURTA = 5;

/* ------------------------------------------------------------------ */
/* Álgebra                                                            */
/* ------------------------------------------------------------------ */

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

const fatorial = (n: number): number => (n <= 1 ? 1 : n * fatorial(n - 1));
const poisson = (k: number, lambda: number) => (Math.pow(lambda, k) * Math.exp(-lambda)) / fatorial(k);

/**
 * Distribuição 1X2 de uma grade de Poisson independente.
 *
 * `rho` (Dixon-Coles) é aplicado quando fornecido. O modo independente é o da
 * camada `poisson`: sem a correção de placar baixo, o empate 0-0 e o 1-1 saem
 * ligeiramente subestimados — o que é justamente a diferença que a camada
 * `dixon` captura.
 *
 * A `dcTau` e o teto da grade vêm do `model.ts`: réplica de fórmula é dívida
 * técnica silenciosa. Este módulo já divergiu do motor uma vez (grade truncada
 * em 7 contra 8) e o erro só aparecia em jogo de λ alto.
 */
export function distribuicao1X2(lambdaHome: number, lambdaAway: number, rho: number | null = null): Distribuicao1X2 {
  const lh = clamp(lambdaHome, 0.01, 8);
  const la = clamp(lambdaAway, 0.01, 8);
  // Mesmo teto adaptativo do motor (`gradeMaxPara`): a réplica não pode truncar
  // num ponto diferente do original em jogo de muitos gols.
  const MAX_GOLS = gradeMaxPara(lh, la);
  let home = 0;
  let draw = 0;
  let away = 0;
  let total = 0;
  for (let x = 0; x <= MAX_GOLS; x++) {
    for (let y = 0; y <= MAX_GOLS; y++) {
      let p = poisson(x, lh) * poisson(y, la);
      if (rho != null) p *= dcTau(x, y, lh, la, rho);
      p = Math.max(0, p);
      total += p;
      if (x > y) home += p;
      else if (x === y) draw += p;
      else away += p;
    }
  }
  if (!(total > 0)) return { home: 1 / 3, draw: 1 / 3, away: 1 / 3 };
  return { home: home / total, draw: draw / total, away: away / total };
}

/**
 * λ dos dois lados a partir de médias de ataque/defesa relativas à média da liga.
 *
 * Espelha `forcasRelativas` + os clamps do `runModel`, de propósito: a camada
 * `poisson` tem que ser o mesmo motor sem os enfeites, não outro motor.
 */
function lambdasDe(
  medias: { atkH: number; defA: number; atkA: number; defH: number },
  amostra: { home: number; away: number },
  leagueHalf: number,
): { home: number; away: number } {
  const rel = (v: number, jogos: number) => shrink(v, jogos, leagueHalf) / leagueHalf;
  const atkH = rel(medias.atkH, amostra.home);
  const defA = rel(medias.defA, amostra.away);
  const atkA = rel(medias.atkA, amostra.away);
  const defH = rel(medias.defH, amostra.home);
  return {
    home: clamp(leagueHalf * atkH * defA * HOME_ADV, 0.15, 4.5),
    away: clamp(leagueHalf * atkA * defH * AWAY_ADJ, 0.12, 4.2),
  };
}

/** Camada que aponta um lado — `null` quando a camada não está disponível. */
export function pickDaCamada(probs: Distribuicao1X2 | null): Lado | null {
  if (!probs) return null;
  if (probs.home >= probs.draw && probs.home >= probs.away) return "home";
  return probs.away >= probs.draw ? "away" : "draw";
}

/** Normaliza uma distribuição que pode não somar exatamente 1. */
function normalizar(p: { home: number; draw: number; away: number }): Distribuicao1X2 | null {
  const soma = p.home + p.draw + p.away;
  if (!(soma > 0) || !Number.isFinite(soma)) return null;
  return { home: p.home / soma, draw: p.draw / soma, away: p.away / soma };
}

/* ------------------------------------------------------------------ */
/* Construção das camadas                                             */
/* ------------------------------------------------------------------ */

type Entrada = {
  homeGames: HistGame[];
  awayGames: HistGame[];
  /** Média de gols da liga (padrão 2,65 como no motor). */
  leagueAvgGols?: number;
  /** Odds 1X2 da Pinnacle (as mesmas que alimentam o EV). */
  odds?: OddsMercado | null;
  /**
   * Probabilidades e λ do motor oficial (`runModel`). Quando vêm, a camada
   * `dixon` é EXATAMENTE o que o site publica — sem risco de divergir da
   * análise da partida por um detalhe de arredondamento ou de H2H.
   */
  motor?: { probs: Distribuicao1X2; lambdaHome: number; lambdaAway: number } | null;
};

const VAZIA = { home: 0, draw: 0, away: 0 };

function camada(
  key: CamadaKey,
  sigla: string,
  rotulo: string,
  descricao: string,
  probs: Distribuicao1X2 | null,
  extras: Pick<Camada, "lambda" | "amostra" | "motivo">,
): Camada {
  return {
    key,
    sigla,
    rotulo,
    descricao,
    disponivel: probs != null,
    motivo: probs != null ? null : extras.motivo,
    probs,
    pick: pickDaCamada(probs),
    lambda: extras.lambda,
    amostra: extras.amostra,
  };
}

/** Camada 1 — Poisson clássico, só gols, com recorte de mando, sem Dixon-Coles. */
function camadaPoisson(rh: TeamRates, ra: TeamRates, leagueHalf: number, amostra: { home: number; away: number }): Camada {
  const motivo =
    amostra.home < MIN_AMOSTRA_CAMADA || amostra.away < MIN_AMOSTRA_CAMADA
      ? `amostra curta (${amostra.home} e ${amostra.away} jogos)`
      : null;
  const lambda = lambdasDe(
    { atkH: rh.gfHome, defA: ra.gaAway, atkA: ra.gfAway, defH: rh.gaHome },
    amostra,
    leagueHalf,
  );
  const probs = motivo ? null : distribuicao1X2(lambda.home, lambda.away, null);
  return camada(
    "poisson",
    "P",
    "Poisson base",
    "Poisson clássico sobre gols: ataque em casa × defesa fora, sem xG e sem ajuste de placar baixo.",
    probs,
    { lambda, amostra, motivo },
  );
}

/** Camada 2 — o motor oficial (Dixon-Coles + xG + H2H), lido do `runModel`. */
function camadaDixon(
  motor: Entrada["motor"],
  amostra: { home: number; away: number },
): Camada {
  const probs = motor ? normalizar(motor.probs) : null;
  const lambda = motor ? { home: motor.lambdaHome, away: motor.lambdaAway } : null;
  return camada(
    "dixon",
    "DC",
    "Dixon-Coles",
    "O motor oficial: gols + xG mesclados, regressão à média, correção de placar baixo e H2H.",
    probs,
    { lambda, amostra, motivo: probs ? null : "o motor oficial não devolveu probabilidades" },
  );
}

/** Camada 3 — só xG: mede criação de chance, ignora o placar. */
function camadaXg(rh: TeamRates, ra: TeamRates, leagueHalf: number, amostra: { home: number; away: number }): Camada {
  const temXg = rh.xgF != null && rh.xgA != null && ra.xgF != null && ra.xgA != null;
  let motivo: string | null = null;
  if (!temXg) motivo = "a fonte não trouxe xG dos dois times";
  else if (amostra.home < MIN_AMOSTRA_CAMADA || amostra.away < MIN_AMOSTRA_CAMADA) {
    motivo = `amostra curta (${amostra.home} e ${amostra.away} jogos)`;
  }
  const lambda = temXg
    ? lambdasDe(
        { atkH: rh.xgF!, defA: ra.xgA!, atkA: ra.xgF!, defH: rh.xgA! },
        amostra,
        leagueHalf,
      )
    : null;
  const probs = motivo || !lambda ? null : distribuicao1X2(lambda.home, lambda.away, null);
  return camada(
    "xg",
    "xG",
    "Só xG",
    "Gols esperados no lugar de gols: mede a chance criada, não o placar que saiu.",
    probs,
    { lambda, amostra, motivo },
  );
}

/** Camada 4 — só os últimos 5 jogos, sem recorte de mando. */
function camadaForma(
  homeGames: HistGame[],
  awayGames: HistGame[],
  leagueHalf: number,
): Camada {
  const janelaH = homeGames.slice(0, JANELA_FORMA_CURTA);
  const janelaA = awayGames.slice(0, JANELA_FORMA_CURTA);
  const amostra = { home: janelaH.length, away: janelaA.length };
  const motivo =
    amostra.home < MIN_AMOSTRA_CAMADA || amostra.away < MIN_AMOSTRA_CAMADA
      ? `amostra curta (${amostra.home} e ${amostra.away} jogos)`
      : null;
  if (motivo) {
    return camada("forma", "F", "Só forma", "Os últimos 5 jogos de cada time, sem recorte de mando.", null, {
      lambda: null,
      amostra,
      motivo,
    });
  }
  const rh = teamRates(janelaH);
  const ra = teamRates(janelaA);
  const lambda = lambdasDe(
    { atkH: rh.gfAvg, defA: ra.gaAvg, atkA: ra.gfAvg, defH: rh.gaAvg },
    amostra,
    leagueHalf,
  );
  return camada(
    "forma",
    "F",
    "Só forma",
    "Os últimos 5 jogos de cada time, sem recorte de mando: o time agora, não a temporada.",
    distribuicao1X2(lambda.home, lambda.away, null),
    { lambda, amostra, motivo: null },
  );
}

/** Camada 5 — mercado implícito (Pinnacle sem overround). */
function camadaMercado(odds: OddsMercado | null | undefined, amostra: { home: number; away: number }): Camada {
  const h = odds?.home ?? null;
  const d = odds?.draw ?? null;
  const a = odds?.away ?? null;
  const desvigado = desvigar([h, d, a]);
  let probs: Distribuicao1X2 | null = null;
  let motivo: string | null = null;
  if (!odds || h == null || d == null || a == null) {
    motivo = "a Pinnacle não cotou o 1X2 deste jogo";
  } else if (!desvigado || desvigado.oddsJustas.some((o) => o == null)) {
    motivo = "odds incompletas — não há como tirar a margem";
  } else {
    const justas = desvigado.oddsJustas as number[];
    probs = normalizar({ home: 1 / justas[0], draw: 1 / justas[1], away: 1 / justas[2] });
    if (!probs) motivo = "odds incoerentes";
  }
  return camada(
    "mercado",
    "M",
    "Mercado-implícito",
    "Probabilidade da Pinnacle com a margem removida: a leitura de quem arrisca dinheiro.",
    probs,
    { lambda: null, amostra, motivo },
  );
}

/* ------------------------------------------------------------------ */
/* Consenso                                                           */
/* ------------------------------------------------------------------ */

const ROTULO_LADO: Record<Lado, string> = { home: "casa", draw: "empate", away: "fora" };

/**
 * Média das camadas disponíveis. Peso igual, como no consenso deles.
 *
 * Devolve `dados_insuficientes` quando há menos de `MIN_CAMADAS_CONSENSO`
 * leituras — publicar "consenso de 2 camadas" é vender média como evidência.
 */
export function consensoDasCamadas(camadas: Camada[], nomes: { home: string; away: string }): Consenso {
  const disponiveis = camadas.filter((c) => c.probs != null);
  const rotuloDo = (l: Lado) => (l === "home" ? nomes.home : l === "away" ? nomes.away : "empate");

  if (disponiveis.length < MIN_CAMADAS_CONSENSO) {
    return {
      status: "dados_insuficientes",
      probs: VAZIA,
      pick: "draw",
      confianca: 0,
      apontam: 0,
      total: disponiveis.length,
      selo: `Painel incompleto: ${disponiveis.length} de ${camadas.length} camadas com dado`,
      divergencia: 0,
      faixaForca: { min: 0, max: 0 },
      oposicao: null,
    };
  }

  const media = { home: 0, draw: 0, away: 0 };
  for (const c of disponiveis) {
    media.home += c.probs!.home;
    media.draw += c.probs!.draw;
    media.away += c.probs!.away;
  }
  const probs = normalizar({
    home: media.home / disponiveis.length,
    draw: media.draw / disponiveis.length,
    away: media.away / disponiveis.length,
  })!;

  const pick = pickDaCamada(probs)!;
  const apontam = disponiveis.filter((c) => c.pick === pick).length;

  const forcas = disponiveis.map((c) => c.probs![pick]);
  const forcaMin = Math.min(...forcas);
  const forcaMax = Math.max(...forcas);
  const divergencia = +((forcaMax - forcaMin) * 100).toFixed(1);

  // Oposição: a camada que mais acredita no lado contrário.
  const opostos: Lado[] = (["home", "draw", "away"] as Lado[]).filter((l) => l !== pick);
  let oposicao: Consenso["oposicao"] = null;
  for (const c of disponiveis) {
    for (const lado of opostos) {
      const p = c.probs![lado];
      if (!oposicao || p > oposicao.prob) {
        oposicao = { camada: c.key, rotulo: c.rotulo, lado, prob: p };
      }
    }
  }

  return {
    status: "ok",
    probs,
    pick,
    confianca: probs[pick],
    apontam,
    total: disponiveis.length,
    selo: `${apontam} de ${disponiveis.length} camadas apontam ${rotuloDo(pick)}`,
    divergencia,
    faixaForca: { min: forcaMin, max: forcaMax },
    oposicao,
  };
}

/* ------------------------------------------------------------------ */
/* Entrada única                                                      */
/* ------------------------------------------------------------------ */

/**
 * Monta o painel completo.
 *
 * A ordem é fixa (base → Dixon-Coles → xG → forma → mercado) e não depende de
 * quais camadas têm dado: a tela mostra a camada indisponível com o motivo, em
 * vez de esconder a linha. Camada que some sem aviso vira painel "5 de 5" que
 * na verdade era 3 de 3.
 */
export function montarPainelCamadas(entrada: Entrada, nomes: { home: string; away: string }): PainelCamadas {
  const leagueHalf = (entrada.leagueAvgGols ?? 2.65) / 2;
  const rh = teamRates(entrada.homeGames);
  const ra = teamRates(entrada.awayGames);
  const amostra = { home: rh.games, away: ra.games };

  const camadas: Camada[] = [
    camadaPoisson(rh, ra, leagueHalf, amostra),
    camadaDixon(entrada.motor ?? null, amostra),
    camadaXg(rh, ra, leagueHalf, amostra),
    camadaForma(entrada.homeGames, entrada.awayGames, leagueHalf),
    camadaMercado(entrada.odds ?? null, amostra),
  ];

  return { camadas, consenso: consensoDasCamadas(camadas, nomes) };
}

/** Exportado para teste: rótulo humano de cada lado. */
export const LADO_ROTULO = ROTULO_LADO;
