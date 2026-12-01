/**
 * FREQUÊNCIA HISTÓRICA — a conta "quantos de N passaram a linha".
 *
 * Antes esta conta existia em TRÊS lugares com regras escritas três vezes:
 *   • `tendencias.ts` → `tendPontos`          (pct com corte de amostra)
 *   • `screener.ts`   → `avaliarLado`/`contar` (pct com corte de cobertura)
 *   • `engine.ts`     → `calcularOportunidades`/`calcularDesapito` (pct cru)
 * Mais uma cópia de `cronologico` no screener. Três implementações da mesma
 * regra divergem no primeiro mercado novo — este módulo é o único lugar.
 *
 * Regras não negociáveis (as mesmas de antes, agora em um só lugar):
 *   • `null` (dado ausente) NUNCA entra na conta como zero.
 *   • `n` é a quantidade de jogos COM dado, não de jogos na janela.
 *   • Amostra menor que `minAmostra` ⇒ `pct` é `null`. Nunca 0%.
 *   • `under` inverte a comparação (o motor nasce pronto para "menos de").
 *
 * Módulo puro: sem banco, sem rede, sem `Date.now()`.
 */
import type { HistGame } from "./espn";

export type Direcao = "over" | "under";

/** Piso de amostra para publicar um percentual (dinheiro de aposta não é lugar para 2/3). */
export const MIN_AMOSTRA = 3;

export type Frequencia = {
  /** Quantos valores passaram a linha. */
  hit: number;
  /** Quantos valores existiam (nunca inclui `null`). */
  n: number;
  /** 0/1 em ordem cronológica (mais antigo → mais recente), para as bolinhas. */
  serie: (0 | 1)[];
  /** 0..100, ou `null` quando `n < minAmostra`. */
  pct: number | null;
};

/** Ordena do mais antigo para o mais recente (as séries são exibidas nessa ordem). */
export function cronologico<T extends { date: string }>(jogos: readonly T[]): T[] {
  return [...jogos].sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

/**
 * Conta quantos valores passaram a linha.
 *
 * `minAmostra` existe para os chamadores que publicam percentual cru (o motor de
 * oportunidades usa 1 — ele não publica `pct`, publica `hit/n` junto do aviso
 * `baseParcial`); todo o resto usa o padrão.
 */
export function calcularFrequencia(
  valores: readonly (number | null | undefined)[],
  linha: number,
  direcao: Direcao = "over",
  opts: { minAmostra?: number } = {},
): Frequencia {
  const pedido = opts.minAmostra;
  const min = Number.isFinite(pedido) && (pedido as number) >= 1 ? Math.floor(pedido as number) : MIN_AMOSTRA;

  const serie: (0 | 1)[] = [];
  for (const v of valores) {
    if (v == null || !Number.isFinite(v)) continue;
    const passou = direcao === "under" ? v < linha : v > linha;
    serie.push(passou ? 1 : 0);
  }
  const n = serie.length;
  const hit = serie.reduce<number>((s, v) => s + v, 0);
  return { hit, n, serie, pct: n >= min ? Math.round((hit / n) * 100) : null };
}

/* =============================================================================
   FREQUÊNCIA DO PICK — o selo "9/10" do card da lista.

   O card mostra um palpite (mercado + seleção). Este é o número que transforma
   o palpite em prova: quantos dos últimos jogos do time passaram aquela linha.
   Só responde mercados que o histórico do time sabe responder — o resto é
   `null`, e a tela simplesmente não mostra selo.
   ========================================================================== */

/** Janela padrão do selo: os 10 jogos mais recentes. */
export const JANELA_PICK = 10;

/** Piso para exibir o selo (abaixo disso o número não é prova, é anedota). */
export const MIN_AMOSTRA_SELO = 5;

export type FrequenciaDoPick = { hit: number; n: number; rotulo: string };

/** Selo pronto para a tela: além do número, de quem é o histórico lido. */
export type FrequenciaSelo = FrequenciaDoPick & { lado: "casa" | "fora" };

const linhaDoSelecao = (selecao: string): { linha: number; direcao: Direcao } | null => {
  const m = selecao.match(/^(Over|Under)\s+(\d+(?:\.\d+)?)$/i);
  if (!m) return null;
  return { linha: Number(m[2]), direcao: m[1].toLowerCase() === "under" ? "under" : "over" };
};

const numeroOuNulo = (v: number | null | undefined): number | null =>
  v == null || !Number.isFinite(v) ? null : v;

/**
 * Frequência do pick no histórico de UM time.
 *
 * `jogos` é o histórico do time escolhido pelo chamador (mandante para
 * `Home`/empate/totais, visitante para `Away`). Totais (Over/Under, BTTS,
 * escanteios, cartões) são do JOGO no ponto de vista daquele time.
 */
export function frequenciaDoPick(
  jogos: readonly HistGame[],
  mercado: string,
  selecao: string,
): FrequenciaDoPick | null {
  if (!jogos.length) return null;
  const janela = cronologico(jogos).slice(-JANELA_PICK);

  const fechar = (f: Frequencia, rotulo: string): FrequenciaDoPick | null =>
    f.n >= MIN_AMOSTRA_SELO ? { hit: f.hit, n: f.n, rotulo } : null;

  switch (mercado) {
    case "1X2": {
      /* `res` é sempre do ponto de vista do time do histórico. */
      if (selecao === "Home") {
        return fechar(calcularFrequencia(janela.map((g) => (g.res === "V" ? 1 : 0)), 0.5), "vence");
      }
      if (selecao === "Away") {
        /* Para o visitante vencer, o histórico é o dele: vitória = `res === "V"`. */
        return fechar(calcularFrequencia(janela.map((g) => (g.res === "V" ? 1 : 0)), 0.5), "vence");
      }
      if (selecao === "Draw") {
        return fechar(calcularFrequencia(janela.map((g) => (g.res === "E" ? 1 : 0)), 0.5), "empate");
      }
      return null;
    }

    case "BTTS": {
      const valores = janela.map((g) => (g.gf > 0 && g.ga > 0 ? 1 : 0));
      return selecao === "No"
        ? fechar(calcularFrequencia(valores, 0.5, "under"), "sem ambas")
        : fechar(calcularFrequencia(valores, 0.5), "ambas");
    }

    case "Over/Under": {
      const alvo = linhaDoSelecao(selecao);
      if (!alvo) return null;
      const valores = janela.map((g) => g.gf + g.ga);
      const rotulo = `${alvo.direcao === "under" ? "−" : "+"}${String(alvo.linha).replace(".", ",")}`;
      return fechar(calcularFrequencia(valores, alvo.linha, alvo.direcao), rotulo);
    }

    case "DoubleChance": {
      if (selecao === "HomeOrDraw") {
        return fechar(calcularFrequencia(janela.map((g) => (g.res !== "D" ? 1 : 0)), 0.5), "dupla");
      }
      if (selecao === "AwayOrDraw") {
        return fechar(calcularFrequencia(janela.map((g) => (g.res !== "V" ? 1 : 0)), 0.5), "dupla");
      }
      if (selecao === "HomeOrAway") {
        return fechar(calcularFrequencia(janela.map((g) => (g.res !== "E" ? 1 : 0)), 0.5), "dupla");
      }
      return null;
    }

    case "Corners": {
      const alvo = linhaDoSelecao(selecao);
      if (!alvo) return null;
      const valores = janela.map((g) => {
        const a = numeroOuNulo(g.corners);
        const b = numeroOuNulo(g.oppCorners);
        return a == null || b == null ? null : a + b;
      });
      return fechar(calcularFrequencia(valores, alvo.linha, alvo.direcao), "cantos");
    }

    case "Cards": {
      const alvo = linhaDoSelecao(selecao);
      if (!alvo) return null;
      const valores = janela.map((g) => {
        const meu = numeroOuNulo(g.yellow) == null && numeroOuNulo(g.red) == null ? null : (g.yellow ?? 0) + (g.red ?? 0);
        const dele = numeroOuNulo(g.oppYellow) == null && numeroOuNulo(g.oppRed) == null ? null : (g.oppYellow ?? 0) + (g.oppRed ?? 0);
        return meu == null || dele == null ? null : meu + dele;
      });
      return fechar(calcularFrequencia(valores, alvo.linha, alvo.direcao), "cartões");
    }

    default:
      /* Mercado que o histórico do time não responde (HT, HT/FT, props…):
         sem selo. Melhor sem prova do que com prova inventada. */
      return null;
  }
}
