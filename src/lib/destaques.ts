/**
 * DESTAQUES DO DIA — filtro "os dois times sustentam a linha".
 *
 * Inspirado no feed de destaques do King Stats (recon em
 * `docs/RELATORIO_KINGSTATS_BR.md` §2.3): a ideia é listar só as oportunidades
 * em que a chance do modelo é alta E a linha não depende de um único time — os
 * DOIS lados, olhando o histórico recente, já "brincam" acima (ou abaixo) da
 * linha.
 *
 * Módulo PURO (sem db, sem fetch, sem React): entra `AnaliseJogo[]` + o
 * "agora", sai a lista pronta. Reaproveita exatamente o que o `opportunitiesEngine`
 * já calculou (`probModelo`, `oportunidades`, `rates`) — nenhum número novo é
 * inventado aqui.
 *
 * Regras (as três do produto):
 *   1. chance do modelo ≥ 80%;
 *   2. início nas próximas 48h (e ainda não começou);
 *   3. cada time, sozinho, sustenta a linha no seu histórico recente.
 *
 * "Sustentar" usa as médias reais por time (`TeamRates`) — nunca probabilidade
 * inventada. Quando a média que a linha exige não existe (ex.: sem dados de
 * cartões), o lado NÃO sustenta e o jogo fica de fora.
 */
import type { AnaliseJogo, OportunidadeValor } from "@/lib/opportunitiesEngine";

/** Janela do destaque: só jogos que começam nas próximas 48 horas. */
export const JANELA_DESTAQUE_HORAS = 48;
/** Piso de chance do modelo para virar destaque (80%). */
export const CHANCE_MIN_DESTAQUE = 0.8;
/** Histórico mínimo, por lado, para dizer que o time "sustenta" a linha (70%). */
export const SUSTENTA_MIN = 0.7;

/**
 * Timestamp do servidor — única leitura de tempo do feed, isolada fora do
 * render (mantém `montarDestaques` puro e satisfaz a regra react-hooks/purity).
 */
export function agoraTimestamp(): number {
  return Date.now();
}

type Rates = AnaliseJogo["rates"]["home"];

export type Destaque = {
  /** A oportunidade de valor que originou o destaque (já pronta do motor). */
  oportunidade: OportunidadeValor;
  /** Cada lado sustentou a linha? (só entra o que tem os dois `true`). */
  sustentam: { casa: boolean; fora: boolean };
  /** Horas até o início (sempre positivo aqui). */
  horasAteInicio: number;
};

/** É um mercado "over"? (over25, cards_over, corners_over…). */
const ehOver = (mercado: string) => mercado.includes("over");

/** Média de gols TOTAL por jogo da equipe (marcados + sofridos). */
function mediaTotalGols(r: Rates): number {
  return (r.gfAvg ?? 0) + (r.gaAvg ?? 0);
}

/**
 * A equipe, sozinha, sustenta a linha do mercado?
 *
 * - gols totais (over/under 2.5): média de gols total por jogo ≥/≤ linha;
 * - cartões / escanteios: `cardsAvg` / `cornersAvg` ≥/≤ linha;
 * - ambas marcam: `scoredRate` ≥ SUSTENTA_MIN (o time marca em ≥70% dos jogos);
 * - 1X2 (sem linha): não se aplica — não entra em destaques.
 */
export function sustentaLado(mercado: string, linha: number | null, r: Rates): boolean {
  if (!r || !(r.games > 0)) return false;

  if (mercado === "btts") {
    return (r.scoredRate ?? 0) >= SUSTENTA_MIN;
  }

  if (mercado.startsWith("cards") || mercado.startsWith("corners")) {
    const v = mercado.startsWith("cards") ? r.cardsAvg : r.cornersAvg;
    if (v == null) return false;
    const L = linha ?? 0;
    return ehOver(mercado) ? v >= L : v <= L;
  }

  if (mercado === "over25" || mercado === "under25") {
    const v = mediaTotalGols(r);
    const L = linha ?? 2.5;
    return ehOver(mercado) ? v >= L : v <= L;
  }

  // Vitória casa/fora/empate não têm "linha" para sustentar.
  return false;
}

/**
 * Gera o feed de Destaques a partir dos jogos já analisados.
 * Ordena por chance do modelo (desc), depois por valor (desc).
 */
export function montarDestaques(analisados: AnaliseJogo[], agoraMs: number): Destaque[] {
  const limite = agoraMs + JANELA_DESTAQUE_HORAS * 3600_000;
  const out: Destaque[] = [];

  for (const a of analisados) {
    if (!a.rates) continue;
    const inicio = Date.parse(a.kickoff);
    if (!Number.isFinite(inicio) || inicio <= agoraMs || inicio > limite) continue;

    for (const o of a.oportunidades) {
      if (o.probModelo < CHANCE_MIN_DESTAQUE) continue;
      const casa = sustentaLado(o.mercado, o.linha, a.rates.home);
      const fora = sustentaLado(o.mercado, o.linha, a.rates.away);
      if (!casa || !fora) continue;
      out.push({
        oportunidade: o,
        sustentam: { casa, fora },
        horasAteInicio: (inicio - agoraMs) / 3600_000,
      });
    }
  }

  return out.sort(
    (x, y) => y.oportunidade.probModelo - x.oportunidade.probModelo || y.oportunidade.valor - x.oportunidade.valor,
  );
}
