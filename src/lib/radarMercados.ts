/**
 * RADAR DE MERCADOS — ranking dos jogos do dia pela probabilidade de bater a linha.
 *
 * Módulo 100% PURO (sem rede, sem banco, sem Next): recebe os confrontos do dia
 * já com o histórico recente dos dois times e devolve, para um mercado e uma
 * linha escolhidos (ex.: "Escanteios Over 9,5"), a lista ranqueada por
 * probabilidade de Over — mais os jogos que ficaram fora por falta de base.
 *
 * Modelo (o mesmo do resto do app):
 *   λ do confronto = λ_mandante + λ_visitante, com cada lado estimado pelo
 *   CRUZAMENTO produzido × cedido — a mesma fórmula do total de gols em
 *   `blocoAnalises.totalGols`:
 *     λ_mandante = (produzido do mandante + cedido do visitante) / 2
 *   O lado cedido é o que o adversário costuma sofrer/permitir; quando ele não
 *   existe na fonte, o lado cai para o próprio produzido (nunca 0 inventado).
 *   P(Over linha) vem de `poissonAcima` (`blocoAnalises`), a cauda de Poisson
 *   que o bloco de análises já publica na tela de jogo.
 *
 * Regras de integridade herdadas de `padraoConsistente.ts` / `escanteiosRapidos.ts`:
 *   - `null`, `undefined`, `NaN` NUNCA viram `0` e não entram no denominador;
 *   - amostra mínima por time (`MIN_AMOSTRA_TIME`) — time curto → jogo vai para
 *     `semBase`, nunca para o rank com número inventado;
 *   - a linha é sempre meia-linha de mercado (9,5; 4,5; 24,5) — validada antes.
 */

import { poissonAcima } from "./blocoAnalises";

export type MercadoRadar = "escanteios" | "cartoes" | "faltas";

/** Recorte mínimo de um jogo histórico — subconjunto de `HistGame` (ESPN). */
export type JogoRadar = {
  date: string;
  corners?: number | null;
  oppCorners?: number | null;
  fouls?: number | null;
  oppFouls?: number | null;
  yellow?: number | null;
  red?: number | null;
  oppYellow?: number | null;
  oppRed?: number | null;
};

export type TimeRadar = {
  nome: string;
  jogos: readonly JogoRadar[];
};

export type ConfrontoRadar = {
  id: string;
  liga: string;
  /** "21:30" já no fuso do produto; `null` quando a fonte não deu hora. */
  hora: string | null;
  casa: TimeRadar;
  fora: TimeRadar;
};

/** Por que o jogo ficou fora do rank — a UI diz a verdade sobre a base. */
export type MotivoSemBase = "amostra-casa" | "amostra-fora";

export type EntradaRadar = {
  id: string;
  liga: string;
  hora: string | null;
  casa: string;
  fora: string;
  /** Linha de mercado validada (sempre x.5). */
  linha: number;
  /** Total esperado do confronto (λ), 2 casas. */
  lambda: number;
  /** P(total > linha), 0..1 com 4 casas — saída direta da cauda de Poisson. */
  prob: number;
  /** Média PRODUZIDA por jogo de cada time, 1 casa (o que o card exibe). */
  mediaCasa: number;
  mediaFora: number;
  /** Jogos com dado real de cada time — a amostra que sustenta o número. */
  amostraCasa: number;
  amostraFora: number;
  /** Da série mesclada abaixo: quantos jogos totais passaram da linha. */
  acertos: number;
  total: number;
  /** Série cronológica (antigo → recente) dos totais dos envolvidos. */
  serie: (0 | 1)[];
};

export type SemBaseRadar = {
  id: string;
  liga: string;
  hora: string | null;
  casa: string;
  fora: string;
  motivo: MotivoSemBase;
  amostraCasa: number;
  amostraFora: number;
};

export type ResultadoRadar = {
  selecionados: EntradaRadar[];
  semBase: SemBaseRadar[];
};

export type OpcoesRadar = {
  /** Piso de probabilidade para entrar no rank (padrão 65%). */
  piso?: number;
  /** Amostra mínima por time (padrão 8 — o mesmo piso do Padrão Consistente). */
  minAmostra?: number;
  maxItens?: number;
};

/** Amostra mínima por time para publicar probabilidade. */
export const MIN_AMOSTRA_TIME = 8;
/** Piso padrão do produto (o mesmo do feed Tips Radar). */
export const PISO_PADRAO = 0.65;
/** Tamanho da série de bolinhas do card. */
export const MAX_SERIE = 10;

/** Linha sugerida ao abrir cada mercado. */
export const LINHA_PADRAO: Record<MercadoRadar, number> = {
  escanteios: 9.5,
  cartoes: 4.5,
  faltas: 24.5,
};

/** Limites do stepper da UI — fora daqui a linha deixa de ser publicável. */
export const FAIXA_LINHA: Record<MercadoRadar, { min: number; max: number }> = {
  escanteios: { min: 5.5, max: 15.5 },
  cartoes: { min: 1.5, max: 8.5 },
  faltas: { min: 12.5, max: 34.5 },
};

export const ROTULO_MERCADO: Record<MercadoRadar, string> = {
  escanteios: "Escanteios",
  cartoes: "Cartões",
  faltas: "Faltas",
};

export const UNIDADE: Record<MercadoRadar, string> = {
  escanteios: "escanteios/jogo",
  cartoes: "cartões/jogo",
  faltas: "faltas/jogo",
};

/* ----------------------------- validação ----------------------------- */

export function ehMercadoRadar(v: unknown): v is MercadoRadar {
  return v === "escanteios" || v === "cartoes" || v === "faltas";
}

/** Só meia-linha de mercado (9,5; 4,5; 24,5) — é o que as casas publicam. */
export function validarLinha(linha: unknown): linha is number {
  return (
    typeof linha === "number" &&
    Number.isFinite(linha) &&
    linha > 0 &&
    Math.abs(linha * 2 - Math.round(linha * 2)) < 1e-9 &&
    Math.round(linha * 2) % 2 === 1
  );
}

export function linhaNaFaixa(mercado: MercadoRadar, linha: number): boolean {
  const f = FAIXA_LINHA[mercado];
  return linha >= f.min && linha <= f.max;
}

/* ----------------------------- extração ----------------------------- */

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

const arred = (v: number, casas: number): number => {
  const f = 10 ** casas;
  return Math.round(v * f) / f;
};

/** Produzido/cedido do jogo na métrica do mercado (cartões = amarelos + vermelhos). */
export function metricasDe(
  mercado: MercadoRadar,
  g: JogoRadar,
): { produzido: number | null; cedido: number | null } {
  switch (mercado) {
    case "escanteios":
      return { produzido: num(g.corners), cedido: num(g.oppCorners) };
    case "faltas":
      return { produzido: num(g.fouls), cedido: num(g.oppFouls) };
    case "cartoes": {
      const y = num(g.yellow);
      const oy = num(g.oppYellow);
      return {
        produzido: y == null ? null : y + (num(g.red) ?? 0),
        cedido: oy == null ? null : oy + (num(g.oppRed) ?? 0),
      };
    }
  }
}

type MediaTime = {
  /** Média do que o time produz por jogo (null = ninguém tem dado). */
  produzido: number | null;
  /** Média do que o time cede por jogo (null = a fonte não publica). */
  cedido: number | null;
  /** Jogos com dado real de produzido — o denominador honesto. */
  amostra: number;
};

/** Médias do time: `null` não entra no denominador, nunca vira 0. */
export function mediaDoTime(mercado: MercadoRadar, jogos: readonly JogoRadar[]): MediaTime {
  let somaProd = 0, nProd = 0, somaCed = 0, nCed = 0;
  for (const g of jogos) {
    const { produzido, cedido } = metricasDe(mercado, g);
    if (produzido != null) {
      somaProd += produzido;
      nProd++;
    }
    if (cedido != null) {
      somaCed += cedido;
      nCed++;
    }
  }
  return {
    produzido: nProd ? somaProd / nProd : null,
    cedido: nCed ? somaCed / nCed : null,
    amostra: nProd,
  };
}

/**
 * λ do lado: cruzamento produzido × cedido do adversário. Sem `cedido` na
 * fonte, o lado cai para o próprio produzido — nunca para zero.
 */
function lambdaDoLado(
  proprio: number,
  cedidoDoAdversario: number | null,
): number {
  return cedidoDoAdversario != null ? (proprio + cedidoDoAdversario) / 2 : proprio;
}

/** λ do confronto: null quando qualquer lado está sem média real. */
export function lambdaDoConfronto(
  mercado: MercadoRadar,
  casa: MediaTime,
  fora: MediaTime,
): number | null {
  if (casa.produzido == null || fora.produzido == null) return null;
  const ladoCasa = lambdaDoLado(casa.produzido, fora.cedido);
  const ladoFora = lambdaDoLado(fora.produzido, casa.cedido);
  return arred(ladoCasa + ladoFora, 2);
}

/**
 * Série mesclada dos DOIS envolvidos: cada ponto é o total da métrica num jogo
 * REAL de um dos times (produzido + cedido daquele jogo). Ordenada do mais
 * antigo para o mais recente, recortada em `MAX_SERIE`. Jogo sem os dois lados
 * do total sai fora — nunca entra como 0.
 */
export function serieDe(
  mercado: MercadoRadar,
  casa: readonly JogoRadar[],
  fora: readonly JogoRadar[],
  linha: number,
): { serie: (0 | 1)[]; acertos: number; total: number } {
  const pontos: { date: string; total: number }[] = [];
  for (const g of [...casa, ...fora]) {
    const { produzido, cedido } = metricasDe(mercado, g);
    if (produzido == null || cedido == null) continue;
    pontos.push({ date: String(g.date ?? ""), total: produzido + cedido });
  }
  pontos.sort((a, b) => a.date.localeCompare(b.date));
  const recorte = pontos.slice(-MAX_SERIE);
  const serie = recorte.map((p) => (p.total > linha ? 1 : 0) as 0 | 1);
  return { serie, acertos: serie.reduce<number>((s, v) => s + v, 0), total: serie.length };
}

/* ------------------------------- núcleo ------------------------------- */

function comparar(a: EntradaRadar, b: EntradaRadar): number {
  if (b.prob !== a.prob) return b.prob - a.prob;
  const amostraA = a.amostraCasa + a.amostraFora;
  const amostraB = b.amostraCasa + b.amostraFora;
  if (amostraB !== amostraA) return amostraB - amostraA;
  if (b.lambda !== a.lambda) return b.lambda - a.lambda;
  return a.id.localeCompare(b.id);
}

/**
 * Ranqueia os confrontos do dia para um mercado/linha: probabilidade de Over
 * via cauda de Poisson sobre o λ cruzado. Times com amostra abaixo do mínimo
 * mandam o jogo para `semBase` — com o motivo apontando o time fraco.
 */
export function ranquearRadar(
  confrontos: readonly ConfrontoRadar[],
  mercado: MercadoRadar,
  linha: number,
  opts: OpcoesRadar = {},
): ResultadoRadar {
  if (!validarLinha(linha)) {
    throw new Error(`Linha inválida: ${String(linha)} — use meia-linha de mercado (ex.: 9.5).`);
  }
  const piso = Math.min(0.99, Math.max(0.01, opts.piso ?? PISO_PADRAO));
  const minAmostra = Math.max(1, Math.floor(opts.minAmostra ?? MIN_AMOSTRA_TIME));
  const maxItens = Math.max(1, Math.floor(opts.maxItens ?? 50));

  const selecionados: EntradaRadar[] = [];
  const semBase: SemBaseRadar[] = [];

  for (const c of confrontos) {
    const mc = mediaDoTime(mercado, c.casa.jogos);
    const mf = mediaDoTime(mercado, c.fora.jogos);

    if (mc.amostra < minAmostra || mf.amostra < minAmostra) {
      semBase.push({
        id: c.id,
        liga: c.liga,
        hora: c.hora,
        casa: c.casa.nome,
        fora: c.fora.nome,
        motivo: mc.amostra < minAmostra ? "amostra-casa" : "amostra-fora",
        amostraCasa: mc.amostra,
        amostraFora: mf.amostra,
      });
      continue;
    }

    const lambda = lambdaDoConfronto(mercado, mc, mf);
    if (lambda == null) {
      /* Amostra cheia mas média real ausente não deve acontecer (a amostra só
         conta jogos com dado) — se acontecer, o jogo fica fora, sem número. */
      semBase.push({
        id: c.id,
        liga: c.liga,
        hora: c.hora,
        casa: c.casa.nome,
        fora: c.fora.nome,
        motivo: "amostra-casa",
        amostraCasa: mc.amostra,
        amostraFora: mf.amostra,
      });
      continue;
    }

    const prob = arred(poissonAcima(linha, lambda), 4);
    if (prob < piso) continue;

    const { serie, acertos, total } = serieDe(mercado, c.casa.jogos, c.fora.jogos, linha);

    selecionados.push({
      id: c.id,
      liga: c.liga,
      hora: c.hora,
      casa: c.casa.nome,
      fora: c.fora.nome,
      linha,
      lambda,
      prob,
      mediaCasa: arred(mc.produzido ?? 0, 1),
      mediaFora: arred(mf.produzido ?? 0, 1),
      amostraCasa: mc.amostra,
      amostraFora: mf.amostra,
      acertos,
      total,
      serie,
    });
  }

  selecionados.sort(comparar);

  return {
    selecionados: selecionados.slice(0, maxItens),
    semBase,
  };
}
