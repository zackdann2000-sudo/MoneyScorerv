/**
 * FATOR FADIGA (descanso curto entre jogos) — módulo PURO (sem db, sem fetch, sem next).
 *
 * ## O que entra
 *
 * Um time que jogou há 2 ou 3 dias entra em campo com o mesmo XI no papel e
 * outra perna na prática: finaliza pior (o ataque rende menos) e recupera pior
 * a linha defensiva (a defesa cede mais). O calendário é público e verificável,
 * então é a informação mais barata que o motor ainda não usava.
 *
 * ## A regra (fixa, auditável)
 *
 * - descanso `< DIAS_DESCANSO_MINIMO` (4 dias) → o lado cansado entra;
 * - esse lado perde `PENALIDADE_ATAQUE_CANSADO` (−5%) no próprio λ de ataque;
 * - e o λ do **adversário** sobe `BONUS_DEFESA_ADVERSARIA` (+5%), porque a
 *   defesa cansada cede mais.
 *
 * Com os dois lados cansados os dois efeitos se cancelam quase exatamente
 * (0,95 × 1,05 = 0,9975) — que é o comportamento desejado: fadiga simétrica
 * não é vantagem para ninguém.
 *
 * ## Regra de Ouro do projeto
 *
 * Sem data de último jogo (ou data inválida), o lado NÃO é declarado cansado:
 * fator 1,00 e nenhum aviso. Nunca "provavelmente desgastado".
 *
 * ## Por que o multiplicador é aplicado ao λ e não à probabilidade
 *
 * A grade de placares (1X2, over, BTTS, placar exato) nasce do λ. Ajustar o λ
 * antes da grade é o único jeito de todas as probabilidades publicadas saírem
 * coerentes com a mesma informação.
 */

/** Abaixo deste descanso (em dias) o lado é considerado cansado. */
export const DIAS_DESCANSO_MINIMO = 4;
/** Multiplicador do λ de ataque do lado cansado (−5%). */
export const PENALIDADE_ATAQUE_CANSADO = 0.95;
/** Multiplicador do λ do ADVERSÁRIO de um lado cansado (+5%). */
export const BONUS_DEFESA_ADVERSARIA = 1.05;

const MS_DIA = 86_400_000;
const DATA_CIVIL_RE = /^\d{4}-\d{2}-\d{2}$/;

const ehDataCivil = (valor: unknown): boolean =>
  typeof valor === "string" && DATA_CIVIL_RE.test(valor.trim());

/** Aceita Date, ISO, epoch ms/s positivos — `null` quando não dá para datar. */
export function emMs(valor: unknown): number | null {
  if (valor == null) return null;
  if (valor instanceof Date) {
    const t = valor.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof valor === "number") {
    if (!Number.isFinite(valor) || valor <= 0) return null;
    /* epoch em segundos (10 dígitos) vs milissegundos (13). */
    return valor < 1e12 ? valor * 1000 : valor;
  }
  if (typeof valor === "string" && valor.trim()) {
    const t = Date.parse(valor.trim());
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

/** Descanso (dias inteiros) entre o último jogo e a referência. `null` = não datável. */
export function diasDeDescanso(
  ultimoJogo: string | Date | number | null | undefined,
  referencia: string | Date | number | null | undefined,
): number | null {
  const jogo = emMs(ultimoJogo);
  const ref = emMs(referencia);
  if (jogo == null || ref == null) return null;
  /* Quando alguma ponta traz só data civil (YYYY-MM-DD), compara dias UTC
     inteiros para evitar erro de ±1 dia por horário/fuso na borda de 4 dias. */
  const dias =
    ehDataCivil(ultimoJogo) || ehDataCivil(referencia)
      ? Math.floor(ref / MS_DIA) - Math.floor(jogo / MS_DIA)
      : Math.floor((ref - jogo) / MS_DIA);
  /* Data futura em relação à referência: o jogo ainda não aconteceu — não é
     descanso, é dado inconsistente. Fora. */
  if (dias < 0) return null;
  return dias;
}

export type DescansoDoLado = {
  /** Nome do time, só para o texto do aviso. */
  time: string;
  /** Dias de descanso entre o último jogo e a referência. `null` = sem data. */
  dias: number | null;
  /** `true` quando o descanso é menor que `DIAS_DESCANSO_MINIMO`. */
  cansado: boolean;
  /** Multiplicador do próprio ataque (1,00 ou `PENALIDADE_ATAQUE_CANSADO`). */
  fatorAtaque: number;
  /** Multiplicador que o lado cansado impõe ao λ do adversário. */
  fatorDefesa: number;
};

export type AjusteFadiga = {
  /** Multiplicador final do λ do mandante. */
  fatorCasa: number;
  /** Multiplicador final do λ do visitante. */
  fatorFora: number;
  casa: DescansoDoLado;
  fora: DescansoDoLado;
  /** `true` quando algum dos lados entrou na regra. */
  aplicado: boolean;
  /** Uma linha por lado cansado, prontas para a tela. */
  avisos: string[];
  /** `avisos` juntos (ou `null`). */
  aviso: string | null;
};

const NAO_CANSADO = (time: string, dias: number | null): DescansoDoLado => ({
  time,
  dias,
  cansado: false,
  fatorAtaque: 1,
  fatorDefesa: 1,
});

/** Descanso de UM lado, a partir da data do último jogo. */
export function descansoDoLado(
  time: string,
  ultimoJogo: string | Date | number | null | undefined,
  referencia: string | Date | number | null | undefined,
): DescansoDoLado {
  const nome = String(time ?? "").trim() || "o time";
  const dias = diasDeDescanso(ultimoJogo, referencia);
  if (dias == null || dias >= DIAS_DESCANSO_MINIMO) return NAO_CANSADO(nome, dias);
  return {
    time: nome,
    dias,
    cansado: true,
    fatorAtaque: PENALIDADE_ATAQUE_CANSADO,
    fatorDefesa: BONUS_DEFESA_ADVERSARIA,
  };
}

/**
 * Ajuste dos dois lados, pronto para o motor.
 *
 * `referencia` é o instante do jogo analisado (o default é o relógio). Passar
 * a data explícita é o que torna o resultado reprodutível em teste e relatório.
 *
 * Nunca lança: entrada vazia/inválida devolve fator 1,00 nos dois lados.
 */
export function ajusteDeFadiga(
  casa: { time: string; ultimoJogo: string | Date | number | null | undefined },
  fora: { time: string; ultimoJogo: string | Date | number | null | undefined },
  referencia?: string | Date | number | null,
): AjusteFadiga {
  const ref = emMs(referencia) != null ? referencia : Date.now();
  const c = descansoDoLado(casa?.time ?? "", casa?.ultimoJogo, ref);
  const f = descansoDoLado(fora?.time ?? "", fora?.ultimoJogo, ref);

  /* Cada λ recebe o próprio desgaste e a defesa frouxa do adversário. */
  const fatorSeguro = (v: number): number => (Number.isFinite(v) && v > 0 ? +v.toFixed(4) : 1);
  const fatorCasa = fatorSeguro(c.fatorAtaque * f.fatorDefesa);
  const fatorFora = fatorSeguro(f.fatorAtaque * c.fatorDefesa);

  const avisos: string[] = [];
  if (c.cansado) {
    avisos.push(
      `Fator Fadiga Aplicado: ${c.time} com ${c.dias} dia${c.dias === 1 ? "" : "s"} de descanso (ataque −5%, λ do adversário +5%).`,
    );
  }
  if (f.cansado) {
    avisos.push(
      `Fator Fadiga Aplicado: ${f.time} com ${f.dias} dia${f.dias === 1 ? "" : "s"} de descanso (ataque −5%, λ do adversário +5%).`,
    );
  }

  return {
    fatorCasa,
    fatorFora,
    casa: c,
    fora: f,
    aplicado: c.cansado || f.cansado,
    avisos,
    aviso: avisos.length ? avisos.join(" ") : null,
  };
}
