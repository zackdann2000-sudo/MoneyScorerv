/**
 * BANKERS — o topo da escala de confiança, medido no ledger.
 *
 * Módulo PURO (sem DB, sem rede, sem React). A consulta mora em
 * `trackRecord.picksComConfianca()`; aqui só existe a régua e a matemática, que
 * o teste roda com linhas de exemplo.
 *
 * ## O que é um Banker
 *
 * Duas réguas, nesta ordem:
 *
 *  1. **TRUST ≥ 9,0** (nota 0–10 de `calcularTrustScore`, congelada em
 *     `value_bet_history.motivo.trust` no instante do pick);
 *  2. **probabilidade do modelo ≥ 80%** quando a nota não foi congelada (pick
 *     anterior à coluna `motivo`) — o palpite é forte pelo mesmo motivo, mas a
 *     nota não existe e inventá-la seria reescrever o passado.
 *
 * Banker é um RECORTE do ledger, não um segundo ledger: a pick continua sendo
 * uma linha só, liquidada uma vez. Assim "Bankers" e "Geral" nunca divergem —
 * é o que permite comparar os dois na mesma tela.
 *
 * ## O que a régua NÃO faz
 *
 * Não promete acerto. Um bucket com 3 liquidações devolve `acerto: null` e a
 * tela diz "aguardando amostra": publicar 2 acertos em 3 como "67%" é o tipo de
 * número que destrói a credibilidade de um track record.
 */

/** Corte de TRUST que define um Banker. */
export const BANKER_TRUST_MIN = 9;

/** Corte de probabilidade do modelo para pick sem nota congelada. */
export const BANKER_PROB_MIN = 0.8;

/** Abaixo disso a taxa de acerto da faixa não é publicada. */
export const AMOSTRA_MINIMA_FAIXA = 10;

/** Linha do ledger que interessa à régua (só o necessário, nada de payload). */
export type PickConfianca = {
  id: number;
  /** Id do jogo na fonte (ESPN) — é o que abre `/jogos/[id]`. */
  matchId: string;
  matchDate: string;
  homeName: string;
  awayName: string;
  leagueName: string;
  mercado: string;
  rotulo: string;
  linha: number | null;
  odd: number | null;
  /** Probabilidade do modelo (0..1). */
  probModelo: number | null;
  evPct: number | null;
  stake: number | null;
  /** pendente | green | red */
  status: string;
  clvPct: number | null;
  /** Nota TRUST 0–10 congelada; `null` = pick antiga ou motivo não gravado. */
  trust: number | null;
  trustRotulo: string | null;
  homeScore: number | null;
  awayScore: number | null;
  /** Frase do motor no instante do pick. */
  porque: string | null;
};

export type FaixaConfianca = {
  key: string;
  rotulo: string;
  /** Limite inferior inclusive. `null` = faixa "sem nota". */
  min: number | null;
  /** Limite superior exclusivo. `null` = aberta para cima / sem nota. */
  max: number | null;
  /** `true` na faixa que define o Banker. */
  banker: boolean;
};

/**
 * Faixas da escala, do topo para baixo.
 *
 * `sem nota` fica por último: ela existe para nenhuma pick sumir da conta sem
 * aviso — e aparece na tela separada, porque misturar com as faixas medidas
 * esconde que ali a nota não existe.
 */
export const FAIXAS_CONFIANCA: FaixaConfianca[] = [
  { key: "9+", rotulo: "9,0 ou mais · Banker", min: BANKER_TRUST_MIN, max: null, banker: true },
  { key: "8-9", rotulo: "8,0 – 8,9", min: 8, max: BANKER_TRUST_MIN, banker: false },
  { key: "7-8", rotulo: "7,0 – 7,9", min: 7, max: 8, banker: false },
  { key: "6-7", rotulo: "6,0 – 6,9", min: 6, max: 7, banker: false },
  { key: "0-6", rotulo: "abaixo de 6,0", min: 0, max: 6, banker: false },
  { key: "sem-nota", rotulo: "sem nota congelada", min: null, max: null, banker: false },
];

/** Faixa da nota. `null` quando a nota não existe (vai para "sem nota"). */
export function faixaDaConfianca(trust: number | null | undefined): FaixaConfianca {
  const semNota = FAIXAS_CONFIANCA[FAIXAS_CONFIANCA.length - 1];
  if (trust == null || !Number.isFinite(trust)) return semNota;
  for (const f of FAIXAS_CONFIANCA) {
    if (f.min == null || f.max == null) continue;
    if (trust >= f.min && trust < f.max) return f;
  }
  // Nota fora de 0–10 (dado corrompido) não vira Banker por acidente.
  return trust >= BANKER_TRUST_MIN ? FAIXAS_CONFIANCA[0] : semNota;
}

/* ------------------------------------------------------------------ */
/* Faixas PÚBLICAS — a tabela de 4 níveis do Track Record             */
/* ------------------------------------------------------------------ */

/**
 * Régua de 4 níveis publicada em `/desempenho`.
 *
 * Por que uma régua separada da de `FAIXAS_CONFIANCA` (6 faixas):
 *
 *  • a tabela do Track Record responde UMA pergunta — "nota alta acerta mais?"
 *    — e para isso quatro degraus bastam. Seis faixas em 4 níveis de detalhe
 *    espalham a amostra e a maioria cai em "aguardando 10 liquidações";
 *  • `/bankers` continua com as seis faixas finas, porque lá o objetivo é
 *    outro: mostrar o ledger pick a pick e onde o Banker começa.
 *
 * Os limites são os mesmos nos dois lugares (9 / 7 / 6) — nenhuma nota muda de
 * nível dependendo da tela.
 */
export type FaixaPublica = {
  key: "banker" | "alto" | "medio" | "baixo" | "sem-nota";
  rotulo: string;
  /** Limite inferior inclusive. `null` = faixa "sem nota". */
  min: number | null;
  /** Limite superior exclusivo. `null` = aberta para cima / sem nota. */
  max: number | null;
  banker: boolean;
};

export const FAIXAS_PUBLICAS: FaixaPublica[] = [
  { key: "banker", rotulo: "Banker · 9,0 ou mais", min: BANKER_TRUST_MIN, max: null, banker: true },
  { key: "alto", rotulo: "Alto · 7,0 – 8,9", min: 7, max: BANKER_TRUST_MIN, banker: false },
  { key: "medio", rotulo: "Médio · 6,0 – 6,9", min: 6, max: 7, banker: false },
  { key: "baixo", rotulo: "Baixo · abaixo de 6,0", min: 0, max: 6, banker: false },
  { key: "sem-nota", rotulo: "Sem nota congelada", min: null, max: null, banker: false },
];

/** Faixa pública da nota. Nota fora da escala cai em "sem nota". */
export function faixaPublicaDe(trust: number | null | undefined): FaixaPublica {
  const semNota = FAIXAS_PUBLICAS[FAIXAS_PUBLICAS.length - 1];
  if (trust == null || !Number.isFinite(trust)) return semNota;
  for (const f of FAIXAS_PUBLICAS) {
    if (f.min == null || f.max == null) continue;
    if (trust >= f.min && trust < f.max) return f;
  }
  return trust >= BANKER_TRUST_MIN ? FAIXAS_PUBLICAS[0] : semNota;
}

/**
 * Agrupa o ledger nos 4 níveis públicos (mais "sem nota").
 *
 * Reusa `contar` de propósito: acerto, ROI e a regra de amostra mínima são os
 * mesmos de `/bankers`. Duas fórmulas de acerto no mesmo app seriam duas
 * verdades diferentes sobre o mesmo pick.
 */
export function agruparPorFaixaPublica(picks: PickConfianca[]): LinhaConfianca[] {
  const porFaixa = new Map<string, PickConfianca[]>();
  for (const f of FAIXAS_PUBLICAS) porFaixa.set(f.key, []);
  for (const p of picks) porFaixa.get(faixaPublicaDe(p.trust).key)!.push(p);
  return FAIXAS_PUBLICAS.map((f) =>
    contar(porFaixa.get(f.key) ?? [], { key: f.key, rotulo: f.rotulo, banker: f.banker }),
  );
}

/**
 * O pick é Banker?
 *
 * TRUST manda quando existe. Sem nota, a probabilidade do modelo decide — e o
 * corte de 80% é uma aproximação DECLARADA, não uma nota inventada.
 */
export function ehBanker(p: Pick<PickConfianca, "trust" | "probModelo">): boolean {
  if (p.trust != null && Number.isFinite(p.trust)) return p.trust >= BANKER_TRUST_MIN;
  return (p.probModelo ?? 0) >= BANKER_PROB_MIN;
}

export type LinhaConfianca = {
  key: string;
  rotulo: string;
  banker: boolean;
  /** Picks na faixa (todas, inclusive pendentes). */
  picks: number;
  /** Picks com resultado (green + red). */
  liquidadas: number;
  greens: number;
  reds: number;
  pendentes: number;
  /** % de acerto. `null` abaixo de `AMOSTRA_MINIMA_FAIXA` liquidações. */
  acerto: number | null;
  /** ROI % com stake fixa de 1 unidade. Mesma regra de amostra do acerto. */
  roi: number | null;
  /** Lucro em unidades (stake fixa 1). */
  lucro: number;
  oddMedia: number | null;
  /** CLV médio (%) das picks com as duas pontas da Pinnacle. */
  clvMedio: number | null;
  comClv: number;
  /** Faltam quantas liquidações para publicar a taxa. */
  faltamParaPublicar: number;
};

export type ResumoConfianca = {
  faixas: LinhaConfianca[];
  /** Recorte Banker (TRUST ≥ 9 ou prob ≥ 80% sem nota). */
  bankers: LinhaConfianca;
  /** Tudo o que existe no ledger (para comparar Banker × Geral na mesma tela). */
  geral: LinhaConfianca;
};

const arred = (v: number, casas = 2): number => {
  const f = 10 ** casas;
  return Math.round(v * f) / f;
};

function media(xs: number[]): number | null {
  if (!xs.length) return null;
  return arred(xs.reduce((s, x) => s + x, 0) / xs.length);
}

/** Conta uma faixa. Green lucra (odd − 1), red perde 1 unidade — igual `clv.ts`. */
function contar(picks: PickConfianca[], base: { key: string; rotulo: string; banker: boolean }): LinhaConfianca {
  let greens = 0;
  let reds = 0;
  let pendentes = 0;
  let lucro = 0;
  const odds: number[] = [];
  const clvs: number[] = [];

  for (const p of picks) {
    if (p.odd != null && Number.isFinite(p.odd) && p.odd > 1) odds.push(p.odd);
    if (p.clvPct != null && Number.isFinite(p.clvPct)) clvs.push(p.clvPct);
    if (p.status === "green") {
      greens++;
      lucro += (p.odd ?? 1) - 1;
    } else if (p.status === "red") {
      reds++;
      lucro -= 1;
    } else {
      pendentes++;
    }
  }

  const liquidadas = greens + reds;
  const publicavel = liquidadas >= AMOSTRA_MINIMA_FAIXA;
  const lucroFinal = arred(lucro, 3);

  return {
    ...base,
    picks: picks.length,
    liquidadas,
    greens,
    reds,
    pendentes,
    acerto: publicavel ? arred((greens / liquidadas) * 100, 1) : null,
    roi: publicavel ? arred((lucro / liquidadas) * 100, 1) : null,
    lucro: lucroFinal,
    oddMedia: liquidadas ? media(odds) : null,
    clvMedio: clvs.length ? media(clvs) : null,
    comClv: clvs.length,
    faltamParaPublicar: Math.max(0, AMOSTRA_MINIMA_FAIXA - liquidadas),
  };
}

/**
 * Agrupa o ledger por faixa de confiança e devolve os dois recortes que a tela
 * compara: **Bankers** e **Geral**.
 *
 * Nenhuma linha é descartada: pick com nota fora da escala cai em "sem nota",
 * pick sem odd continua contando acerto (mas não entra em `oddMedia`).
 */
export function agruparPorConfianca(picks: PickConfianca[]): ResumoConfianca {
  const porFaixa = new Map<string, PickConfianca[]>();
  for (const f of FAIXAS_CONFIANCA) porFaixa.set(f.key, []);

  for (const p of picks) {
    const f = faixaDaConfianca(p.trust);
    porFaixa.get(f.key)!.push(p);
  }

  const faixas = FAIXAS_CONFIANCA.map((f) =>
    contar(porFaixa.get(f.key) ?? [], { key: f.key, rotulo: f.rotulo, banker: f.banker }),
  );

  const bankersPicks = picks.filter((p) => ehBanker(p));
  return {
    faixas,
    bankers: contar(bankersPicks, { key: "banker", rotulo: "Bankers", banker: true }),
    geral: contar(picks, { key: "geral", rotulo: "Geral", banker: false }),
  };
}

/**
 * Picks Banker ordenadas para leitura humana.
 *
 * Ordem: pendentes primeiro (odd ainda jogável, kickoff mais próximo antes),
 * depois resultado do mais recente para o mais antigo. Dentro do mesmo grupo,
 * TRUST desc. Nunca ordenamos por resultado para "embelezar" o topo.
 */
export function ordenarBankers(picks: PickConfianca[]): PickConfianca[] {
  const peso = (p: PickConfianca) => (p.status === "pendente" ? 0 : 1);
  return [...picks].sort((a, b) => {
    const d = peso(a) - peso(b);
    if (d !== 0) return d;
    if (peso(a) === 0) return a.matchDate.localeCompare(b.matchDate);
    return b.matchDate.localeCompare(a.matchDate);
  });
}

/** Extrai a nota congelada do `motivo`. Contrato tolerante: `null` se não há. */
export function trustDoMotivo(motivo: unknown): { trust: number | null; rotulo: string | null; porque: string | null } {
  const m = motivo as { trust?: unknown; trustRotulo?: unknown; porque?: unknown } | null;
  const nota = typeof m?.trust === "number" && Number.isFinite(m.trust) ? m.trust : null;
  return {
    trust: nota,
    rotulo: typeof m?.trustRotulo === "string" ? m.trustRotulo : null,
    porque: typeof m?.porque === "string" ? m.porque : null,
  };
}
