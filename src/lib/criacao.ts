/**
 * CRIAÇÃO — xAG e passes progressivos (FBref/Opta) dentro do motor.
 *
 * De onde vêm os números: dataset público do FBref na temporada 2024-25
 * (`scripts/fbref-dataset.mjs` → `src/lib/fbref/jogadores.ts`). Duas métricas
 * que a API-Football e o ESPN **não** publicam por jogador:
 *
 *   • **xAG** (expected assisted goals) — a parte do xG do time que virou passe
 *     para finalização. É a expectativa de assistência medida, não contagem.
 *   • **Passes progressivos** — passes que aproximam a bola do gol adversário.
 *     Mede o VOLUME de condução de jogo do jogador, não a precisão.
 *
 * PURO: sem rede, sem banco, sem `next`. É aqui que os ajustes moram para que
 * `model.ts` (time) e `playerPropsEngine.ts` (jogador) usem a MESMA conta — a
 * regra do projeto é uma implementação por fórmula.
 *
 * REGRA DE OURO: valor ausente não vira zero e não vira ajuste. Sem xAG, o
 * fator é exatamente 1 e o motivo diz que não havia dado.
 */

/** Perfil criativo de um jogador — só os campos que o motor consome. */
export type PerfilCriativo = {
  /** xAG por 90 minutos (gols assistidos esperados). */
  xag90?: number | null;
  /** Passes progressivos por 90 minutos. */
  progPasses90?: number | null;
};

/** Mediana da amostra (jogadores do FBref 2024-25 com ≥5 jogos completos). */
export const CRIACAO_REF = { xag90: 0.06, progPasses90: 3.39 } as const;

/**
 * Teto do efeito da criação no xG estimado do time: ±6%.
 *
 * Criar mais chance do que a média é evidência fraca de gol futuro — o
 * xG/finalização já conta quase tudo. 6% é o bastante para desempatar dois
 * times parecidos e pequeno o bastante para não virar opinião disfarçada de
 * número.
 */
export const PESO_CRIACAO_XG = 0.06;

/** Peso do xAG no λ de assistências (55% xAG, 45% média observada). */
export const PESO_XAG_ASSIST = 0.55;

/**
 * Expoente do volume progressivo sobre a média de passes certos.
 *
 * `fator = (prog90 / mediana) ^ 0,2`, limitado a ±15%. Expoente 0,2 é
 * passagem fraca de propósito: um jogador que dobra o volume progressivo NÃO
 * dobra os passes certos — a posição e o time continuam mandando mais.
 */
export const PESO_PROG_PASSES = 0.2;
/** Quanto o volume progressivo pode mover o λ de passes certos. */
export const LIMITE_PROG_PASSES = { min: 0.85, max: 1.15 } as const;
/** Teto de segurança do λ de assistências, em múltiplos da média observada. */
export const TETO_XAG_SOBRE_MEDIA = 2.5;

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export type AjusteCriacao = {
  /** Multiplicador aplicado ao xG estimado (1,00 = nenhum dado, nada muda). */
  fator: number;
  aplicado: boolean;
  /** Frase pronta para a tela/relatório. */
  motivo: string;
};

/**
 * Multiplicador do xG estimado a partir do perfil criativo.
 *
 *     d     = 0,6·(xAG/mediana − 1) + 0,4·(progressivos/mediana − 1)
 *     fator = 1 + 0,06·clamp(d, −1, +1)
 *
 * Só entram as métricas PRESENTES, e os pesos são renormalizados entre elas:
 * com uma métrica só, ela responde por todo o ajuste (±6%); com as duas, a que
 * está na mediana puxa o resultado para zero — mais evidência fraca não é a
 * mesma coisa que menos evidência.
 */
export function fatorCriacao(
  perfil?: PerfilCriativo | null,
  ref: { xag90: number; progPasses90: number } = CRIACAO_REF,
): AjusteCriacao {
  const xag = num(perfil?.xag90);
  const prog = num(perfil?.progPasses90);
  if (xag == null && prog == null) {
    return { fator: 1, aplicado: false, motivo: "Sem xAG nem passes progressivos: xG estimado não foi ajustado." };
  }
  const desvio = (v: number | null, mediana: number): number | null =>
    v == null || !(mediana > 0) ? null : Math.max(-1, Math.min(1, v / mediana - 1));
  const dx = desvio(xag, ref.xag90);
  const dp = desvio(prog, ref.progPasses90);
  const validas = ([[0.6, dx], [0.4, dp]] as [number, number | null][]).filter(
    (p): p is [number, number] => p[1] != null,
  );
  const pesoTotal = validas.reduce((s, [w]) => s + w, 0);
  const d = validas.reduce((s, [w, v]) => s + (w / pesoTotal) * v, 0);
  const fator = +(1 + PESO_CRIACAO_XG * Math.max(-1, Math.min(1, d))).toFixed(4);
  const pct = (v: number) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
  const lidos = [
    xag != null ? `xAG ${xag.toFixed(2)}/90` : null,
    prog != null ? `${prog.toFixed(1)} passes progressivos/90` : null,
  ].filter(Boolean);
  return {
    fator,
    aplicado: Math.abs(fator - 1) > 1e-9,
    motivo: `Criação (${lidos.join(" · ")}) ${pct(fator - 1)} no xG estimado.`,
  };
}

/** Aplica `fatorCriacao` a um xG estimado, sem deixar o valor sair do lugar. */
export function ajusteXgPorCriacao(
  xgEstimado: number,
  perfil?: PerfilCriativo | null,
  ref?: { xag90: number; progPasses90: number },
): { xg: number; fator: number; aplicado: boolean; motivo: string } {
  const base = Number(xgEstimado);
  const a = fatorCriacao(perfil, ref);
  if (!Number.isFinite(base) || base <= 0) return { xg: base, fator: 1, aplicado: false, motivo: "xG estimado inválido." };
  return { xg: +(base * a.fator).toFixed(4), fator: a.fator, aplicado: a.aplicado, motivo: a.motivo };
}

/** Par de perfis (casa/fora) que `model.ts` recebe para ajustar os dois λs. */
export type CriacaoDoJogo = { home?: PerfilCriativo | null; away?: PerfilCriativo | null };

export type AjusteCriacaoJogo = {
  aplicado: boolean;
  fatorCasa: number;
  fatorFora: number;
  /** Frase para a lista de fatores da análise. `null` = nada foi ajustado. */
  aviso: string | null;
};

/** Ajuste de criação para os dois lados do confronto (usado em `runModel`). */
export function ajusteCriacaoDoJogo(criacao?: CriacaoDoJogo | null): AjusteCriacaoJogo {
  const casa = fatorCriacao(criacao?.home);
  const fora = fatorCriacao(criacao?.away);
  const aplicado = casa.aplicado || fora.aplicado;
  const trechos = [
    casa.aplicado ? `Mandante: ${casa.motivo}` : null,
    fora.aplicado ? `Visitante: ${fora.motivo}` : null,
  ].filter(Boolean);
  return {
    aplicado,
    fatorCasa: casa.fator,
    fatorFora: fora.fator,
    aviso: aplicado ? trechos.join(" ") : null,
  };
}

/**
 * λ de ASSISTÊNCIAS calibrado por xAG.
 *
 *     λ = 0,55·xAG/90 + 0,45·média observada
 *
 * Com xAG → para de depender só da contagem de assistências (que oscila com a
 * finalização do colega). Sem xAG → devolve a própria média, marcado como não
 * aplicado. Nunca inventa xAG a partir de gols ou de passes.
 */
export function ajusteAssistenciasPorXag(
  mediaObservada: number,
  xag90?: number | null,
): { lambda: number; aplicado: boolean; motivo: string } {
  const media = Number(mediaObservada);
  if (!Number.isFinite(media) || media < 0) return { lambda: 0, aplicado: false, motivo: "Média observada inválida." };
  const xag = num(xag90);
  if (xag == null || media <= 0) {
    return {
      lambda: +media.toFixed(4),
      aplicado: false,
      motivo: "Sem xAG do jogador: assistências pela média observada (nada foi estimado).",
    };
  }
  const teto = Math.max(media * TETO_XAG_SOBRE_MEDIA, media + 0.01);
  const lambda = Math.min(teto, PESO_XAG_ASSIST * xag + (1 - PESO_XAG_ASSIST) * media);
  return {
    lambda: +lambda.toFixed(4),
    aplicado: true,
    motivo: `xAG ${xag.toFixed(2)}/jogo com peso ${Math.round(PESO_XAG_ASSIST * 100)}% (FBref).`,
  };
}

/**
 * λ de PASSES CERTOS com passagem fraca pelo volume progressivo.
 *
 *     fator = clamp((prog/90 ÷ mediana) ^ 0,2, 0,85 … 1,15)
 *
 * Serve para corrigir a janela curta: um jogador recém-recuperado de lesão ou
 * com papel novo no time tem amostra enviesada, e o volume progressivo da
 * temporada diz para que lado a régua deve puxar. Não é previsão de passes.
 */
export function ajustePassesPorProgressao(
  mediaObservada: number,
  progPasses90?: number | null,
  ref: { progPasses90: number } = CRIACAO_REF,
): { lambda: number; fator: number; aplicado: boolean; motivo: string } {
  const media = Number(mediaObservada);
  if (!Number.isFinite(media) || media < 0) return { lambda: 0, fator: 1, aplicado: false, motivo: "Média observada inválida." };
  const prog = num(progPasses90);
  if (prog == null || !(ref.progPasses90 > 0) || media <= 0) {
    return {
      lambda: +media.toFixed(4),
      fator: 1,
      aplicado: false,
      motivo: "Sem passes progressivos do jogador: média observada, sem ajuste.",
    };
  }
  const bruto = Math.pow(prog / ref.progPasses90, PESO_PROG_PASSES);
  const fator = +Math.min(LIMITE_PROG_PASSES.max, Math.max(LIMITE_PROG_PASSES.min, bruto)).toFixed(4);
  return {
    lambda: +(media * fator).toFixed(4),
    fator,
    aplicado: Math.abs(fator - 1) > 1e-9,
    motivo: `${prog.toFixed(1)} passes progressivos/90 (mediana ${ref.progPasses90.toFixed(2)}) → fator ${fator.toFixed(2)} no λ de passes.`,
  };
}
