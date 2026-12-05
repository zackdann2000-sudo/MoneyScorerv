/**
 * "Confira a conta" — a aritmética do pick, aberta passo a passo.
 *
 * Módulo PURO (sem banco, sem rede, sem `next`): recebe o que a UI já tem
 * (odd de mercado, probabilidade do modelo e, quando existe, a odd justa do
 * de-vig) e devolve as etapas da conta em texto pronto para exibir.
 *
 * A regra que governa este arquivo: **nada é inventado**. Odd inválida ou
 * probabilidade ausente devolvem `null` — a UI mostra "sem dados" em vez de um
 * número que o usuário não pode conferir. Odd justa só aparece quando o mercado
 * tinha os dois lados (sem par não existe margem para remover).
 *
 * Por que isso existe: o concorrente publica porcentagem sem fonte. Aqui a
 * conta inteira vai para a tela, e qualquer pessoa refaz no papel.
 */

export type EntradaConta = {
  /** Odd decimal da âncora (Pinnacle). 1.85 → 1/1.85 = 54% implícito. */
  odd: number;
  /** Probabilidade do modelo (0..1). */
  probModelo: number;
  /** Odd justa do mercado (de-vig). `null` quando o mercado não é par. */
  oddJusta?: number | null;
  /** Overround do mercado em fração (0.051 = 5,1% de comissão). */
  margemMercado?: number | null;
  /** Nome da casa âncora, para citar na tela. */
  fonteOdd?: string | null;
};

/** Uma linha da conta: o que é, o número, e como se chega nele. */
export type EtapaConta = {
  rotulo: string;
  valor: string;
  /** A fórmula explícita, em texto, para quem quiser refazer. */
  conta: string;
  destaque?: boolean;
};

export type ContaDoPick = {
  odd: number;
  /** 1/odd — o que a odd diz que acontece, com a comissão embutida. */
  probImplicita: number;
  probModelo: number;
  /** probModelo − probImplicita (fração, não pontos percentuais). */
  edge: number;
  /** (probModelo · odd − 1) · 100. */
  evPct: number;
  oddJusta: number | null;
  probJusta: number | null;
  margemMercado: number | null;
  etapas: EtapaConta[];
  /**
   * Frase de uma linha:
   * "Odd 1.85 (Prob. Implícita: 54%) vs Nossa Probabilidade: 62% (EV: +14.7%)"
   */
  resumo: string;
};

/** Arredonda para 1 casa sem deixar "-0,0" escapar na tela. */
const umaCasa = (v: number) => {
  const n = +(v).toFixed(1);
  return Object.is(n, -0) ? 0 : n;
};

/**
 * Número com casas fixas. Usa PONTO decimal, igual ao resto da UI
 * (`PorqueValor` imprime `odd.toFixed(2)`), para o mesmo pick não aparecer
 * com dois separadores diferentes na mesma tela.
 */
const num = (v: number, casas = 1) => v.toFixed(casas);

/** Porcentagem inteira: 0.5405 → "54%". */
const pctInt = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Monta a conta completa do pick.
 *
 * Devolve `null` quando falta o mínimo para conferir: odd inválida (≤ 1 ou não
 * numérica) ou probabilidade do modelo fora de (0, 1].
 */
export function contaDoPick(e: EntradaConta): ContaDoPick | null {
  const odd = Number(e.odd);
  const probModelo = Number(e.probModelo);
  if (!Number.isFinite(odd) || odd <= 1) return null;
  if (!Number.isFinite(probModelo) || probModelo <= 0 || probModelo > 1) return null;

  const probImplicita = 1 / odd;
  const edge = probModelo - probImplicita;
  const evPct = umaCasa((probModelo * odd - 1) * 100);

  /* Odd justa: só quando veio pronta de `valueBet.oddJustaDe` (que exige par de
     mercado). Nunca recalculamos margem aqui — a conta mora num lugar só. */
  const oddJustaBruta = Number(e.oddJusta);
  const oddJusta =
    Number.isFinite(oddJustaBruta) && oddJustaBruta > 1 ? +oddJustaBruta.toFixed(3) : null;
  const probJusta = oddJusta != null ? +(1 / oddJusta).toFixed(4) : null;
  const margem =
    e.margemMercado != null && Number.isFinite(Number(e.margemMercado))
      ? +Number(e.margemMercado).toFixed(4)
      : null;

  const casa = e.fonteOdd?.trim() || "mercado";
  const sinalEv = evPct >= 0 ? "+" : "";
  const sinalEdge = edge >= 0 ? "+" : "";

  const etapas: EtapaConta[] = [
    {
      rotulo: "Odd de mercado",
      valor: num(odd, 2),
      conta: `cotação da ${casa}`,
    },
    {
      rotulo: "Probabilidade implícita",
      valor: pctInt(probImplicita),
      conta: `1 ÷ ${num(odd, 2)} = ${num(probImplicita * 100, 1)}%`,
    },
    {
      rotulo: "Nossa probabilidade",
      valor: pctInt(probModelo),
      conta: "modelo próprio (Poisson + xG, 5 camadas)",
      destaque: true,
    },
    {
      rotulo: "Diferença",
      valor: `${sinalEdge}${num(edge * 100, 1)} p.p.`,
      conta: `${pctInt(probModelo)} − ${pctInt(probImplicita)}`,
    },
    {
      rotulo: "Valor esperado (EV)",
      valor: `${sinalEv}${num(evPct, 1)}%`,
      conta: `(${num(probModelo, 2)} × ${num(odd, 2)}) − 1 = ${num(evPct / 100, 4)}`,
      destaque: true,
    },
  ];

  if (oddJusta != null) {
    etapas.push({
      rotulo: "Odd justa do mercado",
      valor: num(oddJusta, 2),
      conta:
        margem != null
          ? `a mesma odd sem a comissão da casa (margem ${num(margem * 100, 1)}%)`
          : "a mesma odd sem a comissão da casa",
    });
  }

  return {
    odd: +odd.toFixed(2),
    probImplicita: +probImplicita.toFixed(4),
    probModelo: +probModelo.toFixed(4),
    edge: +edge.toFixed(4),
    evPct,
    oddJusta,
    probJusta,
    margemMercado: margem,
    etapas,
    resumo: `Odd ${num(odd, 2)} (Prob. Implícita: ${pctInt(probImplicita)}) vs Nossa Probabilidade: ${pctInt(probModelo)} (EV: ${sinalEv}${num(evPct, 1)}%)`,
  };
}

/**
 * Leitura curta do que a conta significa, em português de gente.
 * Separada da conta para o componente só escolher a cor.
 */
export function leituraConta(evPct: number): { texto: string; tom: "bom" | "medio" | "fraco" } {
  if (evPct >= 15) {
    return { texto: "O modelo vê vantagem clara sobre o preço desta casa.", tom: "bom" };
  }
  if (evPct >= 5) {
    return { texto: "Vantagem existe, mas é estreita — o preço pode virar.", tom: "medio" };
  }
  return { texto: "Vantagem pequena ou nula. EV baixo continua sendo aposta, não garantia.", tom: "fraco" };
}
