/**
 * Decaimento temporal do histórico — peso exponencial por idade do jogo.
 *
 * ## Por que existe
 *
 * A média da temporada trata um jogo de agosto igual ao da semana passada. A
 * ponderação de forma (`formaRecente`) corrige isso pela POSIÇÃO na série, mas
 * não pela DATA real: um time que voltou de uma pausa de 40 dias aparece com
 * "3 jogos recentes" que já têm 6 semanas. Troca de técnico, troca de elenco na
 * janela e volta de lesão de meio time só aparecem no número se a idade do jogo
 * pesar.
 *
 * Aqui o peso é contínuo no tempo, com meia-vida:
 *
 *     peso = 0,5 ^ (dias_atrás / meia_vida)
 *
 * Com `MEIA_VIDA_DIAS = 60` (padrão da literatura de rating dinâmico para
 * futebol): um jogo de 60 dias pesa 0,5; de 120 dias, 0,25; de 30 dias, ~0,71.
 * Ou seja: o time de 2 meses atrás importa metade, o de 4 meses importa um
 * quarto. Isso faz o motor reagir mais rápido a mudanças reais sem descartar a
 * amostra antiga (o que deixaria a amostra pequena demais para o `shrink`).
 *
 * ## Contrato
 *
 * - Puro: sem `Date.now()` escondido quando `agora` é passado. O default é o
 *   relógio, e por isso todo teste passa `agora` explícito.
 * - **Pesos iguais devolvem a média aritmética exata** (mesmo caminho de bit do
 *   código anterior). É o que garante que amostras sem data ou com a mesma data
 *   não mudem de valor por causa deste módulo.
 * - Data inválida/ausente → peso 1 (não penaliza o que não se sabe datar), e o
 *   peso 1 entra na normalização como qualquer outro.
 */

/** Meia-vida padrão em dias: 60. Um jogo de 60 dias pesa metade. */
export const MEIA_VIDA_DIAS = 60;

/** Teto de meia-vida aceito (10 anos é "sem decaimento" na prática). */
export const MEIA_VIDA_MAX = 3650;

/** Idade mínima considerada 0 (jogo no futuro não ganha peso de 4.7M). */
export const IDADE_MIN_DIAS = 0;

export type OpcoesDecaimento = {
  /** Instante de referência. Default: agora. Aceita Date, epoch ms ou ISO. */
  agora?: Date | string | number;
  /** Meia-vida em dias. Default: `MEIA_VIDA_DIAS`. */
  meiaVidaDias?: number;
};

const MS_DIA = 86_400_000;

/** Converte Date | ISO | epoch (s ou ms) em epoch ms. `null` se não der. */
export function msDe(valor: unknown): number | null {
  if (valor == null) return null;
  if (valor instanceof Date) {
    const t = valor.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof valor === "number") {
    if (!Number.isFinite(valor)) return null;
    // Epoch em segundos (10 dígitos) chega aqui como número pequeno demais.
    return valor < 1e11 ? Math.round(valor * 1000) : Math.round(valor);
  }
  if (typeof valor === "string") {
    const t = Date.parse(valor);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

/** Instante de referência em ms. */
export function agoraMs(opcoes?: OpcoesDecaimento): number {
  return msDe(opcoes?.agora) ?? Date.now();
}

/** Meia-vida normalizada para (0, MEIA_VIDA_MAX]. */
export function meiaVidaDe(opcoes?: OpcoesDecaimento): number {
  const v = Number(opcoes?.meiaVidaDias);
  if (!Number.isFinite(v) || v <= 0) return MEIA_VIDA_DIAS;
  return Math.min(v, MEIA_VIDA_MAX);
}

/** Dias (fracionários) entre `quando` e a referência. `null` se não datável. */
export function diasAtras(quando: unknown, opcoes?: OpcoesDecaimento): number | null {
  const t = msDe(quando);
  if (t == null) return null;
  return (agoraMs(opcoes) - t) / MS_DIA;
}

/**
 * Peso de um jogo pela idade. `dias <= 0` (hoje ou futuro) → 1.
 * Data não datável → 1 (não se pune o desconhecido).
 */
export function pesoDecaimento(dias: number | null, meiaVidaDias: number = MEIA_VIDA_DIAS): number {
  if (dias == null || !Number.isFinite(dias)) return 1;
  if (dias <= IDADE_MIN_DIAS) return 1;
  const meia = Number.isFinite(meiaVidaDias) && meiaVidaDias > 0 ? Math.min(meiaVidaDias, MEIA_VIDA_MAX) : MEIA_VIDA_DIAS;
  const peso = Math.pow(0.5, dias / meia);
  // Piso: um jogo de 5 anos não pode virar 1e-9 e sumir da normalização por
  // erro de arredondamento. 1e-4 mantém a ordem e evita divisão por zero.
  return Math.max(peso, 1e-4);
}

/** Peso de cada jogo da lista, na ordem recebida. */
export function pesosDeJogo(
  jogos: readonly { date?: string | null; kickoff?: string | null }[],
  opcoes?: OpcoesDecaimento,
): number[] {
  const meia = meiaVidaDe(opcoes);
  return jogos.map((j) => pesoDecaimento(diasAtras(j?.date ?? j?.kickoff ?? null, opcoes), meia));
}

export type MediaPonderadaPesos = {
  /** Média ponderada (2 casas por padrão), ou `null` quando nada é válido. */
  media: number | null;
  /** Quantos valores válidos entraram. */
  amostra: number;
  /** Soma dos pesos usados. */
  somaPesos: number;
  /** `true` quando todos os pesos são iguais (caminho da média aritmética). */
  pesosUniformes: boolean;
};

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Média ponderada por pesos explícitos, ignorando `null`/`NaN` e peso 0.
 *
 * Com pesos uniformes devolve a média aritmética **sem** passar por somas
 * ponderadas — é o que mantém o resultado idêntico ao do motor antigo em toda
 * amostra sem datas distintas.
 *
 * `casas = null` desliga o arredondamento. Quem já publicava número sem
 * arredondar (as médias de gols do motor) passa `null` para não mudar de
 * valor; quem sempre arredondou (forma, xG) usa o padrão de 2 casas.
 */
export function mediaPonderadaComPesos(
  valores: readonly (number | null | undefined)[],
  pesos: readonly number[],
  casas: number | null = 2,
): MediaPonderadaPesos {
  let soma = 0, somaPesos = 0, amostra = 0, somaSimples = 0;
  let primeiro: number | null = null;
  let uniformes = true;

  const n = Math.min(valores.length, pesos.length);
  for (let i = 0; i < n; i++) {
    const v = valores[i];
    if (v == null || !Number.isFinite(Number(v))) continue;
    const peso = Number(pesos[i]);
    if (!Number.isFinite(peso) || peso <= 0) continue;
    if (primeiro == null) primeiro = peso;
    else if (uniformes && Math.abs(peso - primeiro) > 1e-9) uniformes = false;
    soma += Number(v) * peso;
    somaPesos += peso;
    somaSimples += Number(v);
    amostra++;
  }

  if (!amostra || somaPesos <= 0) return { media: null, amostra, somaPesos: 0, pesosUniformes: uniformes };
  const media = uniformes ? somaSimples / amostra : soma / somaPesos;
  return { media: casas == null ? media : Math.round(media * 10 ** casas) / 10 ** casas, amostra, somaPesos: round2(somaPesos), pesosUniformes: uniformes };
}

/**
 * Média de uma série com decaimento temporal — atalho para a UI/scripts que só
 * têm `{ date, valor }`.
 */
export function mediaComDecaimento(
  pontos: readonly { date?: string | null; valor: number | null | undefined }[],
  opcoes?: OpcoesDecaimento,
): number | null {
  return mediaPonderadaComPesos(
    pontos.map((p) => p.valor),
    pesosDeJogo(pontos, opcoes),
  ).media;
}
