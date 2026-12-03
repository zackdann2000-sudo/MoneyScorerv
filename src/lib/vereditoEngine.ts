/**
 * Veredito Estatístico (Match Winner).
 *
 * Cruza duas fontes que já existem no app:
 *   • forma recente dos últimos 10 jogos  → peso 70%
 *   • histórico dos confrontos diretos     → peso 30%
 *
 * Regra do produto: se falta base, o campo sai `null` e a tela diz
 * "sem dados suficientes". Nunca preenchemos com média de liga.
 *
 * Módulo puro: sem I/O. Recebe os históricos já carregados.
 */

import { teamRates, caudaPoisson } from "./model";
import { resumirH2H } from "./h2hEngine";
import { fatorFormaAjustada, type FatorForma } from "./formaRecente";
import { INTENSIDADE_PADRAO, MIN_FORCAS } from "./forcaAdversario";
/* Tipo derivado de `teamRates` — evita importar espn.ts (que puxa o banco) só
   por um tipo. Assim o módulo continua compilável e testável isolado. */
type HistGame = Parameters<typeof teamRates>[0][number];

export type ConfiancaVeredito = "alta" | "media" | "baixa";

/**
 * Fator Fadiga (descanso entre jogos).
 *
 * Sai `null` quando algum dos dois lados não tem data de último jogo — o
 * produto prefere não mostrar alerta a inventar descanso.
 */
export type Fadiga = {
  /** dias inteiros desde o último jogo de cada lado */
  casaDias: number | null;
  foraDias: number | null;
  /** diferença absoluta em dias */
  diferenca: number | null;
  maisDescansado: "casa" | "fora" | null;
  /** frase pronta para o card (null quando não há diferença relevante) */
  alerta: string | null;
};

/** Diferença mínima (dias) para virar alerta — 1 dia é calendário, não fadiga. */
export const MIN_DIFERENCA_FADIGA = 2;

/** Dias inteiros entre a data de referência e um jogo. */
function diasDesde(dataJogo: string | undefined | null, referencia: number): number | null {
  if (!dataJogo) return null;
  const t = Date.parse(dataJogo);
  if (!Number.isFinite(t)) return null;
  const dias = Math.floor((referencia - t) / 86_400_000);
  return dias >= 0 ? dias : null;
}

function calcularFadiga(
  homeUltimo: string | undefined,
  awayUltimo: string | undefined,
  refIso: string,
): Fadiga {
  const ref = Date.parse(refIso);
  const referencia = Number.isFinite(ref) ? ref : Date.now();
  const casaDias = diasDesde(homeUltimo, referencia);
  const foraDias = diasDesde(awayUltimo, referencia);
  if (casaDias == null || foraDias == null) {
    return { casaDias, foraDias, diferenca: null, maisDescansado: null, alerta: null };
  }
  const diferenca = Math.abs(casaDias - foraDias);
  const maisDescansado = diferenca < MIN_DIFERENCA_FADIGA ? null : casaDias > foraDias ? "casa" : "fora";
  const alerta =
    maisDescansado === null
      ? null
      : `Fator Fadiga: ${maisDescansado === "casa" ? "mandante" : "visitante"} mais descansado (${Math.max(casaDias, foraDias)}d contra ${Math.min(casaDias, foraDias)}d).`;
  return { casaDias, foraDias, diferenca, maisDescansado, alerta };
}

export type Veredito = {
  /** Probabilidades finais (0..1). */
  probs: {
    home: number;
    draw: number;
    away: number;
    over25: number;
    under25: number;
    btts: number;
  };
  /** Cartões: só existe quando a fonte entrega cartões no histórico. */
  cartoes: {
    media: number;
    over35: number;
    over45: number;
    amostra: number;
  } | null;
  confianca: ConfiancaVeredito;
  /** Por que a confiança é essa — texto curto com os números. */
  motivoConfianca: string;
  lambdas: { casa: number; fora: number };
  /**
   * Ajuste do MFP: quanto a força dos ADVERSÁRIOS de cada lado corrigiu o
   * ataque e a defesa. `aplicado = false` quando não havia força suficiente —
   * aí o número é o mesmo de antes, sem invenção.
   */
  ajusteAdversario: {
    casa: { ataque: FatorForma; defesa: FatorForma; aplicado: boolean };
    fora: { ataque: FatorForma; defesa: FatorForma; aplicado: boolean };
  };
  base: {
    pesoForma: number;
    pesoH2H: number;
    jogosCasa: number;
    jogosFora: number;
    jogosH2H: number;
  };
  /** Justificativa legível, montada apenas com números reais. */
  texto: string;
  /** Descanso entre jogos (Fator Fadiga). */
  fadiga: Fadiga;
};

export const PESO_FORMA_VEREDITO = 0.7;
export const PESO_H2H_VEREDITO = 0.3;
/** Abaixo disso não há base para cruzar. */
export const MIN_JOGOS_VEREDITO = 3;

const MAX_GOLS = 10;

const pois = (k: number, lambda: number): number => {
  let f = 1;
  for (let i = 2; i <= k; i++) f *= i;
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / f;
};

/** Placar 0..10 × 0..10 → 1X2, Over 2.5 e BTTS de uma vez. */
function placarProbabilidades(lambdaCasa: number, lambdaFora: number) {
  let home = 0, draw = 0, away = 0, over25 = 0, btts = 0, total = 0;
  for (let i = 0; i <= MAX_GOLS; i++) {
    const pi = pois(i, lambdaCasa);
    for (let j = 0; j <= MAX_GOLS; j++) {
      const p = pi * pois(j, lambdaFora);
      total += p;
      if (i > j) home += p;
      else if (i === j) draw += p;
      else away += p;
      if (i + j > 2.5) over25 += p;
      if (i > 0 && j > 0) btts += p;
    }
  }
  const n = (v: number) => (total > 0 ? v / total : 0);
  return { home: n(home), draw: n(draw), away: n(away), over25: n(over25), btts: n(btts) };
}

const pct1 = (v: number) => Math.round(v * 100);

const desvioRelativo = (valores: number[]): number | null => {
  const ok = valores.filter((v) => Number.isFinite(v));
  if (ok.length < 3) return null;
  const media = ok.reduce((s, v) => s + v, 0) / ok.length;
  if (media <= 0) return null;
  const variancia = ok.reduce((s, v) => s + (v - media) ** 2, 0) / ok.length;
  return Math.sqrt(variancia) / media;
};

/**
 * @param homeGames últimos jogos do mandante (mais recente primeiro)
 * @param awayGames últimos jogos do visitante (mais recente primeiro)
 * @param h2hGames confrontos diretos com placar (qualquer orientação)
 */
export function vereditar(opts: {
  homeGames: HistGame[] | null | undefined;
  awayGames: HistGame[] | null | undefined;
  h2hGames: { golsCasa: number; golsFora: number; data?: string }[] | null | undefined;
  pesoH2H?: number;
  /** data de referência para o cálculo de descanso (padrão: agora) */
  dataJogo?: string;
  /**
   * Força do adversário de cada jogo, ALINHADA a `homeGames`/`awayGames`
   * (índice 0 = jogo mais recente), com 0 = lanterna e 1 = líder.
   * Ausente/`null` na posição = força desconhecida, e esse jogo entra neutro.
   */
  homeForcas?: (number | null)[] | null;
  awayForcas?: (number | null)[] | null;
  /**
   * Knob de calibração do Fator de Ajuste do Adversário (padrão 1 = regra
   * cheia, 0.8×–1.5×). 0 desliga o ajuste; 0.5 aplica metade; 2 dobra.
   * A fórmula não muda — só a amplitude.
   */
  intensidadeAdversario?: number | null;
}): Veredito | null {
  const home = (opts.homeGames || []).slice(0, 10);
  const away = (opts.awayGames || []).slice(0, 10);
  if (home.length < MIN_JOGOS_VEREDITO || away.length < MIN_JOGOS_VEREDITO) return null;

  const rh = teamRates(home);
  const ra = teamRates(away);

  /* ---- 70%: forma recente (λ de ataque × defesa cruzados) ---- */
  /* ANTES do cruzamento, cada média é corrigida pela força dos adversários que
     a produziram (Fator de Ajuste do Adversário): 3x0 no líder pesa mais que
     3x0 no lanterna, e sofrer 2 gols do líder pesa menos que do lanterna.
     O xG já mesclado em `weightedGfXg`/`weightedGaXg` é preservado — o ajuste
     entra como multiplicador por cima. */
  const intensidade = opts.intensidadeAdversario ?? INTENSIDADE_PADRAO;
  const ajusteCasaAtaque = fatorFormaAjustada(home.map((g) => g.gf), opts.homeForcas, "marcados", MIN_FORCAS, intensidade);
  const ajusteCasaDefesa = fatorFormaAjustada(home.map((g) => g.ga), opts.homeForcas, "sofridos", MIN_FORCAS, intensidade);
  const ajusteForaAtaque = fatorFormaAjustada(away.map((g) => g.gf), opts.awayForcas, "marcados", MIN_FORCAS, intensidade);
  const ajusteForaDefesa = fatorFormaAjustada(away.map((g) => g.ga), opts.awayForcas, "sofridos", MIN_FORCAS, intensidade);

  const ataqueCasa = rh.weightedGfXg * ajusteCasaAtaque.fator;
  const defesaCasa = rh.weightedGaXg * ajusteCasaDefesa.fator;
  const ataqueFora = ra.weightedGfXg * ajusteForaAtaque.fator;
  const defesaFora = ra.weightedGaXg * ajusteForaDefesa.fator;

  const lambdaCasaForma = (ataqueCasa + defesaFora) / 2;
  const lambdaForaForma = (ataqueFora + defesaCasa) / 2;

  /* ---- 30%: H2H (só gols; é o que a fonte entrega) ---- */
  const h2h = resumirH2H(
    (opts.h2hGames || []).map((g) => ({ golsCasa: Number(g.golsCasa), golsFora: Number(g.golsFora), data: g.data })),
  );
  const temH2H = !!h2h && h2h.total >= MIN_JOGOS_VEREDITO;
  const pesoH2H = temH2H ? (opts.pesoH2H ?? PESO_H2H_VEREDITO) : 0;
  const pesoForma = 1 - pesoH2H;

  let lambdaCasa = lambdaCasaForma;
  let lambdaFora = lambdaForaForma;
  if (temH2H && h2h) {
    const totalH2H =
      (opts.h2hGames || []).reduce((s, g) => s + Number(g.golsCasa) + Number(g.golsFora), 0) / h2h.total;
    const somaForma = lambdaCasaForma + lambdaForaForma;
    const fatiaCasa = somaForma > 0 ? lambdaCasaForma / somaForma : 0.5;
    const casaH2H = totalH2H * fatiaCasa;
    const foraH2H = totalH2H * (1 - fatiaCasa);
    lambdaCasa = pesoForma * lambdaCasaForma + pesoH2H * casaH2H;
    lambdaFora = pesoForma * lambdaForaForma + pesoH2H * foraH2H;
  }

  /* Piso/teto: sem isso um 0-0 isolado zera o ataque. */
  lambdaCasa = Math.min(4.5, Math.max(0.3, lambdaCasa));
  lambdaFora = Math.min(4.5, Math.max(0.3, lambdaFora));

  const p = placarProbabilidades(lambdaCasa, lambdaFora);

  /* ---- Cartões: média dos dois times (já inclui cartões do adversário) ---- */
  const cartoesValidos = [rh.cardsAvg, ra.cardsAvg].filter((v): v is number => v != null && Number.isFinite(v) && v > 0);
  const lambdaCartoes = cartoesValidos.length ? cartoesValidos.reduce((s, v) => s + v, 0) / cartoesValidos.length : null;
  const cartoes = lambdaCartoes
    ? {
        media: +lambdaCartoes.toFixed(2),
        over35: +caudaPoisson(3.5, lambdaCartoes).toFixed(4),
        over45: +caudaPoisson(4.5, lambdaCartoes).toFixed(4),
        amostra: cartoesValidos.length,
      }
    : null;

  /* ---- Confiança: tamanho da amostra + consistência dos placares ---- */
  const cv = desvioRelativo([...home, ...away].map((g) => g.gf + g.ga));
  const jogosH2H = h2h?.total || 0;
  const amostraCurta = home.length < 8 || away.length < 8;

  let confianca: ConfiancaVeredito;
  if (!amostraCurta && temH2H && (cv == null || cv <= 0.55)) confianca = "alta";
  else if (home.length >= 5 && away.length >= 5 && (cv == null || cv <= 0.85)) confianca = "media";
  else confianca = "baixa";

  const motivoConfianca =
    confianca === "alta"
      ? `${home.length}+${away.length} jogos de forma, ${jogosH2H} confrontos diretos e placares consistentes.`
      : confianca === "media"
        ? `Base parcial: ${home.length}+${away.length} jogos${temH2H ? ` e ${jogosH2H} H2H` : " sem H2H suficiente"}.`
        : `Amostra curta ou placares irregulares (${home.length}+${away.length} jogos${temH2H ? `, ${jogosH2H} H2H` : ", sem H2H"}).`;

  /* ---- Texto: só números reais ---- */
  const vitoriasCasa = home.filter((g) => g.res === "V").length;
  const partes: string[] = [];
  partes.push(
    `${vitoriasCasa > 0 ? `O mandante venceu ${vitoriasCasa} dos últimos ${home.length}` : `O mandante não venceu nos últimos ${home.length}`}`,
  );
  partes.push(`marcou ${rh.weightedGfXg.toFixed(2)} e sofreu ${rh.weightedGaXg.toFixed(2)} por jogo`);
  partes.push(`o visitante marca ${ra.weightedGfXg.toFixed(2)} e sofre ${ra.weightedGaXg.toFixed(2)}`);
  if (temH2H && h2h) {
    const golsH2H = (opts.h2hGames || []).reduce((s, g) => s + Number(g.golsCasa) + Number(g.golsFora), 0) / h2h.total;
    partes.push(`o H2H (${h2h.total} jogos) aponta ${golsH2H.toFixed(2)} gols por confronto`);
  }
  const ajusteCasa = ajusteCasaAtaque.aplicado || ajusteCasaDefesa.aplicado;
  const ajusteFora = ajusteForaAtaque.aplicado || ajusteForaDefesa.aplicado;
  if (ajusteCasa || ajusteFora) {
    const fmt = (a: FatorForma, d: FatorForma) =>
      `ataque ×${a.fator.toFixed(2)} / defesa ×${d.fator.toFixed(2)}`;
    partes.push(
      `forma corrigida pela força dos adversários (mandante ${fmt(ajusteCasaAtaque, ajusteCasaDefesa)}, visitante ${fmt(ajusteForaAtaque, ajusteForaDefesa)})`,
    );
  }
  const texto = `${partes.join(", ")}. Cruzando forma (${pct1(pesoForma)}%) com H2H (${pct1(pesoH2H)}%): mandante ${pct1(p.home)}%, empate ${pct1(p.draw)}%, visitante ${pct1(p.away)}%.`;

  /* ---- Fator Fadiga: descanso desde o último jogo (usa a data do histórico) ---- */
  const fadiga = calcularFadiga(home[0]?.date, away[0]?.date, opts.dataJogo || new Date().toISOString());

  return {
    probs: {
      home: +p.home.toFixed(4),
      draw: +p.draw.toFixed(4),
      away: +p.away.toFixed(4),
      over25: +p.over25.toFixed(4),
      under25: +(1 - p.over25).toFixed(4),
      btts: +p.btts.toFixed(4),
    },
    cartoes,
    confianca,
    motivoConfianca,
    lambdas: { casa: +lambdaCasa.toFixed(3), fora: +lambdaFora.toFixed(3) },
    ajusteAdversario: {
      casa: { ataque: ajusteCasaAtaque, defesa: ajusteCasaDefesa, aplicado: ajusteCasa },
      fora: { ataque: ajusteForaAtaque, defesa: ajusteForaDefesa, aplicado: ajusteFora },
    },
    base: {
      pesoForma,
      pesoH2H,
      jogosCasa: home.length,
      jogosFora: away.length,
      jogosH2H,
    },
    texto,
    fadiga,
  };
}

/** Alerta de divergência entre o veredito e a odd de mercado. */
export type AlertaVeredito = {
  /** casa | empate | fora | over25 | btts */
  mercado: "home" | "draw" | "away" | "over25" | "btts";
  rotulo: string;
  prob: number;
  odd: number;
  evPct: number;
};

/** EV acima disso vira alerta no radar. */
export const EV_ALERTA_VEREDITO = 10;

/**
 * Compara veredito × odd. Sem odd, sem alerta.
 * `EV = prob × odd − 1` em %.
 */
export function alertasVeredito(
  veredito: Veredito | null | undefined,
  odds: Partial<Record<"home" | "draw" | "away" | "over" | "btts", number | null | undefined>> | null | undefined,
): AlertaVeredito[] {
  if (!veredito || !odds) return [];
  const pares: { mercado: AlertaVeredito["mercado"]; rotulo: string; prob: number; odd: number | null | undefined }[] = [
    { mercado: "home", rotulo: "Vitória do mandante", prob: veredito.probs.home, odd: odds.home },
    { mercado: "draw", rotulo: "Empate", prob: veredito.probs.draw, odd: odds.draw },
    { mercado: "away", rotulo: "Vitória do visitante", prob: veredito.probs.away, odd: odds.away },
    { mercado: "over25", rotulo: "Over 2.5", prob: veredito.probs.over25, odd: odds.over },
    { mercado: "btts", rotulo: "Ambas marcam", prob: veredito.probs.btts, odd: odds.btts },
  ];
  return pares
    .filter((x): x is typeof x & { odd: number } => typeof x.odd === "number" && x.odd > 1)
    .map((x) => {
      const ev = (x.prob * x.odd - 1) * 100;
      return { mercado: x.mercado, rotulo: x.rotulo, prob: +x.prob.toFixed(4), odd: x.odd, evPct: +ev.toFixed(1) };
    })
    .filter((x) => x.evPct >= EV_ALERTA_VEREDITO)
    .sort((a, b) => b.evPct - a.evPct);
}
