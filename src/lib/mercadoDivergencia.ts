/**
 * DIVERGÊNCIA DE MERCADO — módulo PURO (sem db, sem fetch, sem next).
 *
 * O falso EV mais comum do value betting: o modelo acha 40% num evento que a
 * Pinnacle paga 3,50 (28,6% implícitos), o pick garimpa +40% de "edge" — e a
 * odd **sobe** até o apito. Odd que sobe é dinheiro informado saindo daquele
 * lado. O modelo não errou a conta: errou a leitura do mercado.
 *
 * Este módulo traduz esse movimento em um FATOR do TRUST, não em uma nova
 * probabilidade. A probabilidade do modelo continua a mesma; o que cai é a
 * confiança — e a UI diz por quê.
 *
 * ## Quando a regra liga
 *
 * Só em **longshot**: odd atual **acima de 2,00**. Abaixo disso a odd se move
 * por centavos de margem e o sinal vira ruído; acima, a linha carrega opinião.
 *
 * Só quando existe **divergência de verdade**: `probModelo − 1/odd ≥ 10 p.p.`.
 * Sem isso não há "EV contra o mercado" para desmentir.
 *
 * ## O que cada movimento faz
 *
 *   odd subiu ≥ 15%  → `contra` forte  → TRUST × 0,65
 *   odd subiu ≥  6%  → `contra` leve   → TRUST × 0,80
 *   odd caiu  ≥  6%  → `a_favor`       → TRUST × 1,00 (não premia, só não pune)
 *   entre −6% e +6%  → `neutra`        → TRUST × 1,00
 *   sem as duas pontas → `sem_dado`    → TRUST × 1,00
 *
 * Assimetria proposital: o mercado confirmando NÃO aumenta a nota. Quem
 * aumenta é o CLV medido depois; aqui só se desconta risco comprovado.
 *
 * Regra de Ouro: sem odd de abertura (o ledger não registrou este mercado
 * antes), o fator é 1,00 e não existe aviso. Nunca inventamos "linha em fuga".
 */

/** As duas pontas do movimento, na MESMA casa (Pinnacle). */
export type MovimentoOdds = {
  /** Odd no primeiro registro do pick (a "abertura" que já temos no ledger). */
  abertura?: number | null;
  /** Odd agora. */
  atual?: number | null;
};

export type DirecaoMercado = "contra" | "a_favor" | "neutra" | "sem_dado";

export type DivergenciaMercado = {
  direcao: DirecaoMercado;
  /** (atual ÷ abertura − 1) × 100. Negativo = odd caiu, mercado comprou o lado. */
  movimentoPct: number | null;
  /** Multiplicador do TRUST (0,65 · 0,80 · 1,00). */
  fator: number;
  /** `true` só quando a nota realmente muda. */
  aplicada: boolean;
  /** Frase pronta para a UI. `null` quando não há o que avisar. */
  aviso: string | null;
};

/** Abaixo disso a odd é "curta" e o movimento não é lido como opinião. */
export const DIVERGENCIA_ODD_MIN = 2.0;
/** Divergência mínima entre modelo e mercado para a regra valer (10 p.p.). */
export const DIVERGENCIA_EDGE_MIN = 0.1;
/** Movimento (%) que já conta como linha em fuga. */
export const MOVIMENTO_CONTRA_LEVE = 6;
/** Movimento (%) que caracteriza fuga forte. */
export const MOVIMENTO_CONTRA_FORTE = 15;
/** Desconto de TRUST na fuga leve. */
export const FATOR_CONTRA_LEVE = 0.8;
/** Desconto de TRUST na fuga forte. */
export const FATOR_CONTRA_FORTE = 0.65;

const valida = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 1.01;

/**
 * Movimento da odd + leitura da divergência contra o modelo.
 *
 * Nunca lança. Entrada incompleta → `sem_dado` com fator 1,00.
 */
export function divergenciaDeMercado(
  mov: MovimentoOdds | null | undefined,
  probModelo: number,
  oddAtual: number,
): DivergenciaMercado {
  const neutro: DivergenciaMercado = {
    direcao: "sem_dado",
    movimentoPct: null,
    fator: 1,
    aplicada: false,
    aviso: null,
  };

  const abertura = mov?.abertura;
  const atual = valida(oddAtual) ? oddAtual : mov?.atual;
  if (!valida(abertura) || !valida(atual)) return neutro;
  if (!Number.isFinite(probModelo) || probModelo <= 0 || probModelo >= 1) return neutro;

  const movimentoPct = Math.round((atual / abertura - 1) * 1000) / 10;

  /* Fora do longshot ou sem divergência real: movimento existe, mas não é lido. */
  const edge = probModelo - 1 / atual;
  const leituraVale = atual > DIVERGENCIA_ODD_MIN && edge >= DIVERGENCIA_EDGE_MIN;
  if (!leituraVale) {
    return { ...neutro, direcao: "neutra", movimentoPct };
  }

  if (movimentoPct >= MOVIMENTO_CONTRA_FORTE) {
    return {
      direcao: "contra",
      movimentoPct,
      fator: FATOR_CONTRA_FORTE,
      aplicada: true,
      aviso:
        `Linha em fuga: a Pinnacle abriu em ${fmt(abertura)} e agora está em ${fmt(atual)} ` +
        `(+${movimentoPct.toFixed(1)}%). O mercado está saindo deste lado — o EV de ${Math.round(edge * 100)} p.p. ` +
        `pode ser leitura nossa, não valor. TRUST reduzido.`,
    };
  }

  if (movimentoPct >= MOVIMENTO_CONTRA_LEVE) {
    return {
      direcao: "contra",
      movimentoPct,
      fator: FATOR_CONTRA_LEVE,
      aplicada: true,
      aviso:
        `Odd subiu de ${fmt(abertura)} para ${fmt(atual)} (+${movimentoPct.toFixed(1)}%) contra um EV ` +
        `de ${Math.round(edge * 100)} p.p. Movimento contrário ao nosso lado: TRUST reduzido.`,
    };
  }

  if (movimentoPct <= -MOVIMENTO_CONTRA_LEVE) {
    return {
      direcao: "a_favor",
      movimentoPct,
      fator: 1,
      aplicada: false,
      aviso: `Odd caiu de ${fmt(abertura)} para ${fmt(atual)} (${movimentoPct.toFixed(1)}%) — o mercado foi na direção do nosso lado. TRUST não muda; quem mede isso é o CLV.`,
    };
  }

  return { direcao: "neutra", movimentoPct, fator: 1, aplicada: false, aviso: null };
}

const fmt = (v: number) => v.toFixed(2).replace(".", ",");
