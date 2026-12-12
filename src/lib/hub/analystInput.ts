/**
 * MONTAGEM DO INSUMO DO QUANT — `Analysis` do motor → JSON da camada 1.
 *
 * O objeto `Analysis` (lib/model.ts) carrega tudo o que o NOSSO modelo calculou,
 * mas não carrega três coisas que o quant precisa e que moram em outros lugares:
 *
 *  - identidade do jogo (nome dos times, liga, data) — vem da fixture;
 *  - odds publicadas — `hub_bookmaker_odd` (Pinnacle quando cotou);
 *  - média de cartões do árbitro — `lib/arbitros` (`media()` já protegida,
 *    0 jogos = null).
 *
 * Por isso a assinatura é `buildAnalystInput(analysis, contexto)`: o primeiro
 * argumento é o motor, o segundo são esses três insumos externos. O que faltar
 * entra como `null` de propósito — é assim que a camada 1 é forçada a declarar
 * a lacuna no bloco CONFIANÇA em vez de completar com média de liga.
 *
 * Módulo PURO: nenhuma consulta, nenhum fetch. Quem lê o banco é o chamador.
 */
import type { Analysis } from "../model";
import type { AnalistaInput, OddDoInsumo } from "./analystTypes";

/** Linha crua de `hub_bookmaker_odd` que o chamador já selecionou. */
export type OddCrua = {
  market: string;
  selection: string;
  bookmaker: string;
  bookmakerSlug: string;
  odds: number;
  isPick?: boolean;
};

export type ContextoAnalista = {
  casa: string;
  fora: string;
  liga?: string | null;
  /** Data/hora do jogo (ISO). `null` = não publicada. */
  dataJogo?: string | Date | null;
  /** Forma recente dos dois lados, mais recente primeiro ("VVEDV"). */
  forma?: { home: string; away: string } | null;
  /** Odds reais do jogo (todas as casas que cotaram). */
  odds?: OddCrua[] | null;
  /**
   * Árbitro do jogo. `cartoesPorJogo` deve vir de `media()` (lib/arbitros),
   * que devolve `null` sem amostra — nunca 0.
   */
  arbitro?: { nome: string | null; cartoesPorJogo: number | null; amostra: number | null; fonte?: string | null } | null;
  /** Confronto direto resumido (`hub_fixture_context.h2h`). */
  h2h?: { matches: number; homeWins: number; draws: number; awayWins: number; avgTotalGoals: number | null } | null;
  /** Relógio injetável para o teste não depender da hora. */
  geradoEm?: string;
};

/** Casa que o quant deve citar como referência de preço. */
const CASA_REFERENCIA = "pinnacle";

/** Teto de linhas de odd no insumo (o prompt não é lugar de catálogo inteiro). */
const MAX_LINHAS_ODD = 24;

const iso = (d: string | Date | null | undefined): string | null => {
  if (!d) return null;
  if (d instanceof Date) return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  const parsed = new Date(d);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : d;
};

const finitoOuNulo = (v: number | null | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/**
 * Odds para o insumo: Pinnacle primeiro, depois as marcadas como pick, depois
 * o resto — e o corte em `MAX_LINHAS_ODD` nunca deixa uma linha sem preço.
 */
function linhasDeOdd(odds: OddCrua[] | null | undefined): OddDoInsumo[] {
  const validas = (odds ?? [])
    .filter((o) => Number.isFinite(o?.odds) && o.odds > 1.01 && !!o.market && !!o.selection)
    .map<OddDoInsumo>((o) => ({
      mercado: o.market,
      selecao: o.selection,
      casa: o.bookmaker,
      slug: o.bookmakerSlug,
      odd: o.odds,
      pick: o.isPick === true,
    }));

  const peso = (o: OddDoInsumo) => (o.slug === CASA_REFERENCIA ? 0 : o.pick ? 1 : 2);
  return validas.sort((a, b) => peso(a) - peso(b) || a.mercado.localeCompare(b.mercado)).slice(0, MAX_LINHAS_ODD);
}

/**
 * Monta o JSON do quant. Nada aqui "completa" dado: o que o motor ou o chamador
 * não entregou sai `null` para virar lacuna declarada na camada 1.
 */
export function buildAnalystInput(analysis: Analysis, ctx: ContextoAnalista): AnalistaInput {
  const p = analysis.probs;
  const rates = analysis.rates;
  const linhas = linhasDeOdd(ctx.odds);

  /* Casa de referência: Pinnacle quando cotou; senão a primeira casa que
     apareceu (é só o que está no insumo — não é recomendação). */
  const casaReferencia =
    linhas.find((l) => l.slug === CASA_REFERENCIA)?.casa ??
    linhas.find((l) => l.pick)?.casa ??
    linhas[0]?.casa ??
    null;

  return {
    gerado_em: ctx.geradoEm ?? new Date().toISOString(),
    liga: ctx.liga ?? null,
    jogo: { casa: ctx.casa, fora: ctx.fora, data_hora: iso(ctx.dataJogo) },
    xg_for_10: {
      casa: finitoOuNulo(rates?.home?.xgF),
      fora: finitoOuNulo(rates?.away?.xgF),
      xg_contra_casa: finitoOuNulo(rates?.home?.xgA),
      xg_contra_fora: finitoOuNulo(rates?.away?.xgA),
      cobertura: finitoOuNulo(analysis.xg?.coverage),
      fonte: analysis.xg?.fonte ?? null,
    },
    modelo: {
      status: analysis.status,
      tipo: analysis.model_type,
      amostra: {
        casa: analysis.sample?.home ?? 0,
        fora: analysis.sample?.away ?? 0,
        media_liga: finitoOuNulo(analysis.sample?.leagueAvg),
      },
      lambda_casa: finitoOuNulo(analysis.lambdaHome),
      lambda_fora: finitoOuNulo(analysis.lambdaAway),
      gols_esperados:
        Number.isFinite(analysis.lambdaHome) && Number.isFinite(analysis.lambdaAway)
          ? +(analysis.lambdaHome + analysis.lambdaAway).toFixed(2)
          : null,
      prob_casa: finitoOuNulo(p?.home),
      prob_empate: finitoOuNulo(p?.draw),
      prob_fora: finitoOuNulo(p?.away),
      over_2_5: finitoOuNulo(p?.over25),
      under_2_5: finitoOuNulo(p?.under25),
      btts: finitoOuNulo(p?.btts),
      placares_provaveis: (analysis.topScores ?? []).slice(0, 5).map((s) => ({ placar: s.score, prob: s.p })),
      cartoes_esperados: finitoOuNulo(analysis.extras?.cards?.lambda),
      confianca: analysis.confidence ?? null,
    },
    mercado: {
      casa_referencia: casaReferencia,
      tem_odd: linhas.length > 0,
      linhas,
      /* Closing line não é publicada pelo fornecedor: o campo existe para a
         camada 1 declarar a lacuna (modelos institucionais comparam com o
         fechamento; nós não temos esse número). */
      fechamento: null,
    },
    forma: {
      casa: ctx.forma?.home ?? null,
      fora: ctx.forma?.away ?? null,
    },
    descanso: {
      casa_dias: finitoOuNulo(analysis.fadiga?.casa?.dias),
      fora_dias: finitoOuNulo(analysis.fadiga?.fora?.dias),
      aviso: analysis.fadiga?.aviso ?? null,
    },
    arbitro: {
      nome: ctx.arbitro?.nome ?? null,
      cartoes_por_jogo: finitoOuNulo(ctx.arbitro?.cartoesPorJogo),
      amostra: finitoOuNulo(ctx.arbitro?.amostra),
      fonte: ctx.arbitro?.fonte ?? null,
    },
    confronto_direto: ctx.h2h
      ? {
          jogos: ctx.h2h.matches,
          vitorias_casa: ctx.h2h.homeWins,
          empates: ctx.h2h.draws,
          vitorias_fora: ctx.h2h.awayWins,
          media_gols: finitoOuNulo(ctx.h2h.avgTotalGoals),
        }
      : null,
    /* Desfalque só entra como frase pronta quando o motor moveu o λ: a fonte
       publica o nome e a redução, e é isso que o quant precisa ver. */
    desfalques: [analysis.desfalques?.detalheCasa, analysis.desfalques?.detalheFora].filter(
      (d): d is string => !!d && d.trim().length > 0,
    ),
    rotacao: analysis.rotacao?.aviso ?? null,
    ausencias: analysis.ausencias?.avisos?.filter((a) => a.trim().length > 0) ?? [],
    fatores: (analysis.factors ?? []).filter((f) => f.trim().length > 0),
  };
}
