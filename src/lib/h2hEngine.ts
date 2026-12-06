/**
 * H2H Real — frequências reais dos últimos confrontos diretos.
 *
 * REGRA DE OURO: nada é estimado aqui. Cada número é uma contagem de jogos
 * reais. Quando a fonte não entrega o dado (cartões, faltas, escanteios), o
 * campo volta `null` e a tela mostra "Sem dados históricos" — nunca um chute.
 *
 * Módulo puro: sem import, sem I/O, sem rede.
 */

export type H2HJogoReal = {
  /** Gols do mandante do jogo histórico (não do time da casa de hoje). */
  golsCasa: number;
  golsFora: number;
  /** ISO da data do confronto — usado só para desempate do placar mais comum. */
  data?: string;
  cartoes?: number | null;
  faltas?: number | null;
  escanteios?: number | null;
};

/** Contagem de um mercado: `acertos` de `total` jogos. */
export type Frequencia = {
  acertos: number;
  total: number;
  /** 0..100, arredondado. */
  pct: number;
};

export type PlacarComum = {
  /** "1-0" no sentido casa-fora do confronto histórico. */
  placar: string;
  golsCasa: number;
  golsFora: number;
  vezes: number;
  pct: number;
  /** vezes/total sem arredondar (0..1). */
  prob: number;
  /** Odd que pagaria o preço justo se a frequência fosse a probabilidade. */
  oddJusta: number;
};

export type H2HResumo = {
  total: number;
  /** false quando há menos de 3 confrontos: número existe, mas é coincidência. */
  confiavel: boolean;
  over15: Frequencia | null;
  over25: Frequencia | null;
  over35: Frequencia | null;
  btts: Frequencia | null;
  cleanSheets: Frequencia | null;
  placarComum: PlacarComum | null;
  medias: {
    cartoes: number | null;
    faltas: number | null;
    escanteios: number | null;
  };
  /** Frase pronta, montada só com o que existe. */
  texto: string;
};

export const MIN_H2H_CONFIAVEL = 3;

const freq = (acertos: number, total: number): Frequencia => ({
  acertos,
  total,
  pct: total ? Math.round((acertos / total) * 100) : 0,
});

const valido = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const mediaDe = (valores: unknown[]): number | null => {
  const ok = valores.filter(valido);
  if (!ok.length) return null;
  return +(ok.reduce((s, v) => s + v, 0) / ok.length).toFixed(2);
};

/**
 * Resumo dos confrontos. Devolve `null` quando não há nenhum jogo com placar —
 * a tela então mostra "Sem dados históricos".
 */
export function resumirH2H(jogos: H2HJogoReal[] | null | undefined): H2HResumo | null {
  const limpos = (jogos || []).filter(
    (g) => valido(Number(g?.golsCasa)) && valido(Number(g?.golsFora)) && !Number.isNaN(Number(g.golsCasa)) && !Number.isNaN(Number(g.golsFora)),
  );
  if (!limpos.length) return null;

  const total = limpos.length;
  const soma = (fn: (g: H2HJogoReal) => boolean) => limpos.filter(fn).length;

  const over15 = freq(soma((g) => g.golsCasa + g.golsFora > 1.5), total);
  const over25 = freq(soma((g) => g.golsCasa + g.golsFora > 2.5), total);
  const over35 = freq(soma((g) => g.golsCasa + g.golsFora > 3.5), total);
  const btts = freq(soma((g) => g.golsCasa > 0 && g.golsFora > 0), total);
  /* Clean sheet em qualquer lado: algum time terminou sem levar gol. */
  const cleanSheets = freq(soma((g) => g.golsCasa === 0 || g.golsFora === 0), total);

  /* Placar exato mais repetido. Empate na contagem → o mais recente ganha. */
  const mapa = new Map<string, { golsCasa: number; golsFora: number; vezes: number; ultimo: number }>();
  for (const g of limpos) {
    const chave = `${g.golsCasa}-${g.golsFora}`;
    const atual = mapa.get(chave);
    const quand = g.data ? new Date(g.data).getTime() : 0;
    if (atual) {
      atual.vezes++;
      atual.ultimo = Math.max(atual.ultimo, quand || 0);
    } else {
      mapa.set(chave, { golsCasa: g.golsCasa, golsFora: g.golsFora, vezes: 1, ultimo: quand || 0 });
    }
  }

  let placarComum: PlacarComum | null = null;
  for (const [chave, v] of mapa) {
    if (!placarComum || v.vezes > placarComum.vezes) {
      placarComum = {
        placar: chave,
        golsCasa: v.golsCasa,
        golsFora: v.golsFora,
        vezes: v.vezes,
        pct: Math.round((v.vezes / total) * 100),
        prob: +(v.vezes / total).toFixed(4),
        oddJusta: +(total / v.vezes).toFixed(2),
      };
    }
  }

  const medias = {
    cartoes: mediaDe(limpos.map((g) => g.cartoes)),
    faltas: mediaDe(limpos.map((g) => g.faltas)),
    escanteios: mediaDe(limpos.map((g) => g.escanteios)),
  };

  const partes: string[] = [];
  partes.push(`Em ${total} confronto${total > 1 ? "s" : ""} direto${total > 1 ? "s" : ""}`);
  partes.push(`Over 1.5 saiu em ${over15.acertos} (${over15.pct}%)`);
  partes.push(`Over 2.5 em ${over25.acertos} (${over25.pct}%)`);
  partes.push(`ambas marcaram em ${btts.acertos} (${btts.pct}%)`);
  if (placarComum && placarComum.vezes > 1) {
    partes.push(`e o placar ${placarComum.placar.replace("-", "×")} se repetiu ${placarComum.vezes}×`);
  }
  const texto = `${partes.slice(0, 1).join("")}: ${partes.slice(1).join(", ")}.`;

  return {
    total,
    confiavel: total >= MIN_H2H_CONFIAVEL,
    over15,
    over25,
    over35,
    btts,
    cleanSheets,
    placarComum,
    medias,
    texto,
  };
}

export type DivergenciaPlacar = {
  /** Odd justa pela frequência observada (1/p). */
  oddJusta: number;
  /** Odd do mercado para aquele placar exato, quando a fonte publica. */
  oddMercado: number;
  /** lucro esperado em % de stake: (prob × oddMercado − 1) × 100. */
  evPct: number;
  /** "valor" quando a odd de mercado paga acima do justo. */
  rotulo: "valor" | "neutro" | "evitar";
};

/**
 * Cruza o placar mais comum com a odd de mercado do placar exato.
 * Sem odd de mercado, devolve `null` — não existe divergência sem preço.
 */
export function divergenciaPlacar(
  placarComum: PlacarComum | null | undefined,
  oddMercado: number | null | undefined,
): DivergenciaPlacar | null {
  if (!placarComum || !valido(oddMercado as number) || (oddMercado as number) <= 1) return null;
  const evPct = +((placarComum.prob * (oddMercado as number) - 1) * 100).toFixed(1);
  return {
    oddJusta: placarComum.oddJusta,
    oddMercado: oddMercado as number,
    evPct,
    rotulo: evPct >= 10 ? "valor" : evPct >= 0 ? "neutro" : "evitar",
  };
}

/* ===================== O QUE MAIS ACONTECE NO CONFRONTO ===================== */

/**
 * UM mercado do confronto direto com a frequência observada.
 *
 * `acertos`/`total` são contagem de jogos reais — nunca estimativa. `total` é o
 * número de confrontos que TINHAM aquele dado, que pode ser menor que o total de
 * confrontos (ex.: cartões sem fonte em jogo antigo).
 */
export type InsightH2H = {
  /** Chave estável para a UI/testes (`over15`, `btts`, `cartoes45`…). */
  id: string;
  /** Nome legível ("Over 1.5 gols"). */
  rotulo: string;
  acertos: number;
  total: number;
  /** 0..100, arredondado. */
  pct: number;
};

/** Catálogo de métricas do confronto, na ordem em que são avaliadas. */
const MERCADOS_H2H: ReadonlyArray<{
  id: string;
  rotulo: string;
  saiu: (g: H2HJogoReal) => boolean;
  /** O jogo tem o dado necessário? Sem isto a métrica não concorre. */
  temDado: (g: H2HJogoReal) => boolean;
}> = [
  { id: "over15", rotulo: "Over 1.5 gols", saiu: (g) => g.golsCasa + g.golsFora > 1.5, temDado: () => true },
  { id: "over25", rotulo: "Over 2.5 gols", saiu: (g) => g.golsCasa + g.golsFora > 2.5, temDado: () => true },
  { id: "over35", rotulo: "Over 3.5 gols", saiu: (g) => g.golsCasa + g.golsFora > 3.5, temDado: () => true },
  { id: "btts", rotulo: "Ambas marcam", saiu: (g) => g.golsCasa > 0 && g.golsFora > 0, temDado: () => true },
  { id: "cleanSheet", rotulo: "Alguém sem sofrer gol", saiu: (g) => g.golsCasa === 0 || g.golsFora === 0, temDado: () => true },
  { id: "cartoes45", rotulo: "Cartões Over 4.5", saiu: (g) => (g.cartoes as number) > 4.5, temDado: (g) => valido(g.cartoes) },
  { id: "cartoes35", rotulo: "Cartões Over 3.5", saiu: (g) => (g.cartoes as number) > 3.5, temDado: (g) => valido(g.cartoes) },
  { id: "escanteios95", rotulo: "Escanteios Over 9.5", saiu: (g) => (g.escanteios as number) > 9.5, temDado: (g) => valido(g.escanteios) },
  { id: "escanteios85", rotulo: "Escanteios Over 8.5", saiu: (g) => (g.escanteios as number) > 8.5, temDado: (g) => valido(g.escanteios) },
  { id: "faltas215", rotulo: "Faltas Over 21.5", saiu: (g) => (g.faltas as number) > 21.5, temDado: (g) => valido(g.faltas) },
];

/**
 * AS 3 COISAS QUE MAIS ACONTECEM no confronto direto.
 *
 * Recebe os últimos confrontos (idealmente 10) e devolve os três mercados de
 * maior frequência observada, do mais frequente para o menos frequente. Empate
 * de frequência desempata pela amostra maior (mais jogos com o dado) e depois
 * pela ordem de `MERCADOS_H2H` — resultado determinístico, sem sorteio.
 *
 * Devolve `null` quando não há pelo menos `MIN_H2H_CONFIAVEL` confrontos com
 * placar, ou quando nenhum mercado tem essa base. Nunca devolve lista vazia
 * fingindo análise.
 */
export function analiseH2H(
  jogos: H2HJogoReal[] | null | undefined,
  limite = 3,
): InsightH2H[] | null {
  if (!Array.isArray(jogos)) return null;
  const limpos = jogos
    .slice(0, 10)
    .filter((g) => g && valido(Number(g.golsCasa)) && valido(Number(g.golsFora)));
  if (limpos.length < MIN_H2H_CONFIAVEL) return null;

  const avaliados: InsightH2H[] = [];
  for (const m of MERCADOS_H2H) {
    const comDado = limpos.filter((g) => m.temDado(g));
    /* Amostra curta não vira insight: mesma régua do resto do produto. */
    if (comDado.length < MIN_H2H_CONFIAVEL) continue;
    const acertos = comDado.filter((g) => m.saiu(g)).length;
    avaliados.push({
      id: m.id,
      rotulo: m.rotulo,
      acertos,
      total: comDado.length,
      pct: Math.round((acertos / comDado.length) * 100),
    });
  }
  if (!avaliados.length) return null;

  const ordem = new Map(MERCADOS_H2H.map((m, i) => [m.id, i]));
  avaliados.sort((a, b) => b.pct - a.pct || b.total - a.total || (ordem.get(a.id) ?? 0) - (ordem.get(b.id) ?? 0));
  return avaliados.slice(0, Math.max(1, limite));
}
