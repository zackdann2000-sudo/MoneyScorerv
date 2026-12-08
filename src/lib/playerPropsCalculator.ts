/**
 * Fórmula VISÍVEL do Terminal de Análise Individual (PURO).
 *
 * A probabilidade publicada na tela não pode ser uma caixa-preta. Aqui cada
 * número tem origem declarada e o resultado sai junto com o seu breakdown:
 *
 *     P = ( w_forma·taxaForma + w_h2h·taxaH2H + w_liga·taxaLiga ) · fatorCasaFora
 *
 *   • taxaForma  — frequência com que o jogador passou da linha nos últimos 10 jogos;
 *   • taxaH2H    — a mesma frequência, só nos confrontos contra este adversário;
 *   • taxaLiga   — média das taxas dos jogadores da mesma amostra (baseline da liga);
 *   • casa/fora  — FATOR multiplicativo declarado (não é dado, é parâmetro do modelo).
 *
 * Regras que o produto não negocia:
 *   1. Componente sem dado na fonte NÃO vira 0 nem é estimado: ele sai da conta
 *      e os pesos dos componentes restantes são RENORMALIZADOS (e o breakdown
 *      mostra isso em texto).
 *   2. Sem nenhum componente com dado, `probabilidade` é `null` e
 *      `indisponivel: true` — a UI escreve "Indisponível".
 *   3. O resultado é limitado à faixa [PISO_PROB, TETO_PROB]; quando o limite
 *      morde, o breakdown diz que mordeu.
 *
 * Sem rede, sem banco, sem import de runtime.
 */

import { avaliarSerie } from "./screenerProps";

/* ------------------------------- parâmetros ------------------------------- */

/** Peso da forma recente (últimos 10 jogos). */
export const PESO_FORMA = 0.5;
/** Peso do confronto direto (H2H). */
export const PESO_H2H = 0.3;
/** Peso da média da liga (baseline da amostra). */
export const PESO_LIGA = 0.2;

/**
 * Fator casa/fora do modelo. É um parâmetro DECLARADO, não um dado da fonte:
 * o breakdown sempre mostra o multiplicador aplicado, para o usuário saber que
 * essa parte vem do modelo e não do histórico.
 */
export const FATOR_CASA = 1.06;
export const FATOR_FORA = 0.94;

/** Janela da "forma" em jogos. */
export const JANELA_FORMA_VISIVEL = 10;
/** Amostra mínima de H2H para o componente entrar na conta. */
export const MIN_H2H_VISIVEL = 3;
/** Amostra mínima de jogadores na piscina para a "média da liga" existir. */
export const MIN_PISCINA_LIGA = 5;
/** Faixa publicada — evita 0% e 100% categóricos no card. */
export const PISO_PROB = 0.02;
export const TETO_PROB = 0.98;

export type ComponenteId = "forma" | "h2h" | "liga" | "casa_fora";

export type Componente = {
  id: ComponenteId;
  rotulo: string;
  /** Taxa observada 0..1. `null` = a fonte não tem o dado. */
  valor: number | null;
  /** Peso nominal (0 no fator casa/fora, que é multiplicativo). */
  peso: number;
  /** Pontos de probabilidade que este componente entregou (0..1), já normalizado. */
  contribuicao: number | null;
  disponivel: boolean;
  /** Frase curta com a origem/número ("70% em 10 jogos", "×1.06"). */
  detalhe: string;
};

export type ConfiancaFormula = "alta" | "media" | "baixa" | "sem_base";

export type PropTransparente = {
  jogadorId: string | null;
  nome: string;
  time: string | null;
  linha: number;
  /** Probabilidade final 0..1. `null` = nenhum componente com dado. */
  probabilidade: number | null;
  /** Mesma probabilidade em 0..100 arredondado (o número do card). */
  probabilidadePct: number | null;
  /** Média ponderada antes do fator casa/fora (0..1). */
  base: number | null;
  componentes: Componente[];
  /** Linhas prontas para a UI, na ordem em que devem ser lidas. */
  breakdown: string[];
  /** Resumo de uma linha, sem o nome: "70% em casa nos últimos 10 + 50% no H2H → 68%". */
  resumo: string;
  /** Ex.: "Jogador X: 70% em casa nos últimos 10 + 50% no H2H (5 jogos) → 68%". */
  frase: string;
  amostraForma: number;
  amostraH2H: number;
  /** Quantos jogadores formaram a baseline da liga (0 = sem baseline). */
  amostraLiga: number;
  confianca: ConfiancaFormula;
  indisponivel: boolean;
};

/** Taxa de acerto de uma série contra a linha. `null` sem amostra mínima. */
function taxaDeSerie(
  valores: readonly (number | null | undefined)[],
  linha: number,
  janela: number,
): { taxa: number; acertos: number; amostra: number } | null {
  const r = avaliarSerie([...valores], { condicao: "pelo_menos", linha, janela, taxaMinima: 0 });
  if (!r) return null;
  return { taxa: r.taxa / 100, acertos: r.acertos, amostra: r.amostra };
}

const pct = (v: number | null): string => (v == null ? "—" : `${Math.round(v * 100)}%`);

/**
 * Baseline da liga: média das taxas de acerto dos jogadores da MESMA amostra.
 *
 * Recebe a série de cada jogador (cronológica) e a linha do mercado. Jogador
 * sem amostra mínima no mercado simplesmente não entra na média (não vira 0%.
 * `null` quando há menos de `MIN_PISCINA_LIGA` jogadores válidos.
 */
export function taxaLiga(
  series: ReadonlyArray<readonly (number | null | undefined)[]>,
  linha: number,
  opts: { minJogadores?: number } = {},
): { taxa: number; amostra: number } | null {
  const minimo = Math.max(1, Math.floor(opts.minJogadores ?? MIN_PISCINA_LIGA));
  const taxas: number[] = [];
  for (const s of series) {
    const t = taxaDeSerie(s, linha, s.length);
    if (t) taxas.push(t.taxa);
  }
  if (taxas.length < minimo) return null;
  return { taxa: taxas.reduce((a, b) => a + b, 0) / taxas.length, amostra: taxas.length };
}

export type EntradaFormula = {
  nome: string;
  jogadorId?: string | null;
  time?: string | null;
  /** Linha do mercado (`0.5`, `1.5`, `2.5`...). */
  linha: number;
  /** Série do jogador na JANELA (cronológica: mais antigo → mais recente). */
  serieForma: ReadonlyArray<number | null | undefined>;
  /** Série do jogador contra este adversário (pode vir vazia). */
  serieH2H?: ReadonlyArray<number | null | undefined>;
  /** Baseline da liga já calculada por `taxaLiga` (0..1). */
  taxaLiga?: number | null;
  /** Quantos jogadores formaram a baseline (só para exibir). */
  amostraLiga?: number;
  /** Jogo de hoje é casa? `null`/`undefined` = mando desconhecido, fator não aplica. */
  emCasa?: boolean | null;
};

/**
 * Calcula a probabilidade com breakdown auditável.
 *
 * Nunca lança: entrada sem dado devolve `probabilidade: null` e a lista de
 * componentes dizendo, um por um, o que faltou.
 */
export function calcularPropTransparente(e: EntradaFormula): PropTransparente {
  const linha = Number.isFinite(e.linha) ? e.linha : 0.5;
  const serieForma = e.serieForma.slice(-JANELA_FORMA_VISIVEL);

  const forma = taxaDeSerie(serieForma, linha, JANELA_FORMA_VISIVEL);
  const h2hBruto = e.serieH2H ?? [];
  const h2hValidos = h2hBruto.filter((v) => v != null && Number.isFinite(Number(v))).length;
  const h2hCalculado = taxaDeSerie(h2hBruto, linha, h2hBruto.length);
  const h2h = h2hCalculado && h2hCalculado.amostra >= MIN_H2H_VISIVEL ? h2hCalculado : null;
  const liga =
    e.taxaLiga != null && Number.isFinite(Number(e.taxaLiga))
      ? { taxa: Number(e.taxaLiga), amostra: Math.max(0, Math.floor(e.amostraLiga ?? 0)) }
      : null;

  const componentes: Componente[] = [
    {
      id: "forma",
      rotulo: "Forma (últimos 10)",
      valor: forma ? forma.taxa : null,
      peso: PESO_FORMA,
      contribuicao: null,
      disponivel: !!forma,
      detalhe: forma
        ? `${pct(forma.taxa)} em ${forma.amostra} de ${serieForma.length} jogos`
        : "Indisponível: a fonte não publicou este dado para o jogador.",
    },
    {
      id: "h2h",
      rotulo: "Confronto direto (H2H)",
      valor: h2h ? h2h.taxa : null,
      peso: PESO_H2H,
      contribuicao: null,
      disponivel: !!h2h,
      detalhe: h2h
        ? `${pct(h2h.taxa)} em ${h2h.acertos} de ${h2h.amostra} confrontos`
        : h2hValidos > 0
          ? `Amostra curta: ${h2hValidos} confronto(s), mínimo ${MIN_H2H_VISIVEL}.`
          : "Sem confronto direto com este dado.",
    },
    {
      id: "liga",
      rotulo: "Média da liga",
      valor: liga ? liga.taxa : null,
      peso: PESO_LIGA,
      contribuicao: null,
      disponivel: !!liga,
      detalhe: liga
        ? `${pct(liga.taxa)} (baseline de ${liga.amostra} jogadores)`
        : `Indisponível: menos de ${MIN_PISCINA_LIGA} jogadores com amostra na liga.`,
    },
  ];

  const emCasa = e.emCasa ?? null;
  const fator = emCasa == null ? null : emCasa ? FATOR_CASA : FATOR_FORA;
  componentes.push({
    id: "casa_fora",
    rotulo: emCasa == null ? "Casa/fora" : emCasa ? "Fator casa" : "Fator fora",
    valor: fator,
    peso: 0,
    contribuicao: null,
    disponivel: fator != null,
    detalhe:
      fator == null
        ? "Mando de campo indisponível."
        : `×${fator.toFixed(2)} — parâmetro do modelo, não dado da fonte.`,
  });

  const usados = componentes.filter((c) => c.id !== "casa_fora" && c.disponivel);
  const somaPesos = usados.reduce((s, c) => s + c.peso, 0);

  const breakdown: string[] = [];
  if (!usados.length || somaPesos <= 0) {
    breakdown.push("Sem nenhum componente com dado na fonte: probabilidade indisponível.");
    return {
      jogadorId: e.jogadorId ?? null,
      nome: e.nome,
      time: e.time ?? null,
      linha,
      probabilidade: null,
      probabilidadePct: null,
      base: null,
      componentes,
      breakdown,
      resumo: "sem dados suficientes — Indisponível",
      frase: `${e.nome}: sem dados suficientes — Indisponível.`,
      amostraForma: forma?.amostra ?? 0,
      amostraH2H: h2h?.amostra ?? 0,
      amostraLiga: liga?.amostra ?? 0,
      confianca: "sem_base",
      indisponivel: true,
    };
  }

  let base = 0;
  for (const c of usados) {
    const contrib = ((c.valor as number) * c.peso) / somaPesos;
    c.contribuicao = +contrib.toFixed(4);
    base += contrib;
    breakdown.push(
      `${c.rotulo}: ${pct(c.valor)} com peso ${Math.round((c.peso / somaPesos) * 100)}% → ${(
        contrib * 100
      ).toFixed(1)} p.p.`,
    );
  }
  /* Componente sem dado: o peso dele foi redistribuído — e isso é dito. */
  for (const c of componentes) {
    if (c.id === "casa_fora") continue;
    if (!c.disponivel) breakdown.push(`${c.rotulo}: indisponível — peso redistribuído entre os demais.`);
  }

  let prob = base;
  if (fator != null) {
    prob = base * fator;
    breakdown.push(`Ajuste casa/fora: ×${fator.toFixed(2)} → ${pct(prob)}.`);
  } else {
    breakdown.push("Ajuste casa/fora não aplicado (mando de campo desconhecido).");
  }

  let limitado = false;
  if (prob < PISO_PROB) {
    prob = PISO_PROB;
    limitado = true;
  } else if (prob > TETO_PROB) {
    prob = TETO_PROB;
    limitado = true;
  }
  if (limitado) breakdown.push(`Limitado à faixa publicada (${pct(PISO_PROB)}–${pct(TETO_PROB)}).`);
  breakdown.push(`Probabilidade final: ${pct(prob)}.`);

  const amostraForma = forma?.amostra ?? 0;
  const amostraH2H = h2h?.amostra ?? 0;
  const confianca: ConfiancaFormula =
    amostraForma >= 8 && amostraH2H >= MIN_H2H_VISIVEL
      ? "alta"
      : amostraForma >= 5
        ? "media"
        : amostraForma >= 3
          ? "baixa"
          : "sem_base";

  const partes: string[] = [];
  if (forma) {
    partes.push(`${pct(forma.taxa)} ${emCasa == null ? "" : emCasa ? "em casa " : "fora "}nos últimos 10`.replace("  ", " "));
  }
  if (h2h) partes.push(`${pct(h2h.taxa)} no H2H (${h2h.amostra} jogo${h2h.amostra > 1 ? "s" : ""})`);
  if (liga) partes.push(`liga em ${pct(liga.taxa)}`);
  const resumo = `${partes.join(" + ")}${fator != null ? `, ${emCasa ? "casa" : "fora"} (×${fator.toFixed(2)})` : ""} → ${pct(prob)}`;
  const frase = `${e.nome}: ${resumo}`;

  return {
    jogadorId: e.jogadorId ?? null,
    nome: e.nome,
    time: e.time ?? null,
    linha,
    probabilidade: +prob.toFixed(4),
    probabilidadePct: Math.round(prob * 100),
    base: +base.toFixed(4),
    componentes,
    breakdown,
    resumo,
    frase,
    amostraForma,
    amostraH2H,
    amostraLiga: liga?.amostra ?? 0,
    confianca,
    indisponivel: false,
  };
}

/**
 * Calcula a fórmula para um lote de jogadores do mesmo mercado.
 *
 * A baseline da liga é calculada UMA vez, sobre a piscina inteira (todos os
 * jogadores passados), e reaproveitada por todos — assim os cards comparam o
 * jogador contra a mesma referência. `emCasa` vem do lado: `home` = casa.
 */
export function calcularLoteTransparente(
  entradas: ReadonlyArray<Omit<EntradaFormula, "taxaLiga" | "amostraLiga">>,
  linha: number,
  opts: { minPiscina?: number } = {},
): PropTransparente[] {
  const piscina = taxaLiga(
    entradas.map((en) => en.serieForma),
    linha,
    { minJogadores: opts.minPiscina ?? MIN_PISCINA_LIGA },
  );
  return entradas.map((en) =>
    calcularPropTransparente({
      ...en,
      linha,
      taxaLiga: piscina?.taxa ?? null,
      amostraLiga: piscina?.amostra ?? 0,
    }),
  );
}
