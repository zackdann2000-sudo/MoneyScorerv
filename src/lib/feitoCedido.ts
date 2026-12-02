/**
 * FEITO × CEDIDO — resumo por métrica para o confronto.
 *
 * "Feito" = o que o time produz por jogo (média dos últimos jogos).
 * "Cedido" = o que o time cede ao adversário (media dos `opp.*` na mesma janela).
 *
 * Módulo PURO (sem rede, sem banco): recebe os históricos dos dois times e
 * devolve, para cada métrica principal, o feito/cedido de cada lado e qual time
 * leva VANTAGEM no confronto daquela métrica (o que produz vs o que o outro cede).
 *
 * Regra de ouro (dados): média só sobre jogos com dado; sem base, `null` (a UI
 * mostra "Indisponível") — nunca inventa número.
 */

export type JogoFeitoCedido = {
  corners?: number | null;
  oppCorners?: number | null;
  yellow?: number | null;
  red?: number | null;
  oppYellow?: number | null;
  oppRed?: number | null;
  shots?: number | null;
  oppShots?: number | null;
  sot?: number | null;
  oppSot?: number | null;
};

export type MetricaFeitoCedido = "corners" | "cards" | "shots" | "sot";

export type LadoFeitoCedido = {
  /** Média do que o time produz por jogo (null = sem dado). */
  feito: number | null;
  /** Média do que o time cede por jogo (null = sem dado). */
  cede: number | null;
  /** Jogos com dado de "feito". */
  amostra: number;
};

export type LinhaFeitoCedido = {
  metrica: MetricaFeitoCedido;
  rotulo: string;
  casa: LadoFeitoCedido;
  fora: LadoFeitoCedido;
  /** Quem leva vantagem no confronto desta métrica (null = indefinido). */
  vantagem: "casa" | "fora" | null;
};

const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const cartoes = (a: number | null | undefined, b: number | null | undefined): number | null =>
  a == null && b == null ? null : (a ?? 0) + (b ?? 0);

/** Definição das métricas exibidas (ordem do produto). */
const METRICAS: {
  id: MetricaFeitoCedido;
  rotulo: string;
  feito: (g: JogoFeitoCedido) => number | null;
  cede: (g: JogoFeitoCedido) => number | null;
}[] = [
  { id: "corners", rotulo: "Escanteios", feito: (g) => num(g.corners), cede: (g) => num(g.oppCorners) },
  { id: "cards", rotulo: "Cartões", feito: (g) => cartoes(g.yellow, g.red), cede: (g) => cartoes(g.oppYellow, g.oppRed) },
  { id: "shots", rotulo: "Finalizações", feito: (g) => num(g.shots), cede: (g) => num(g.oppShots) },
  { id: "sot", rotulo: "Chutes no gol", feito: (g) => num(g.sot), cede: (g) => num(g.oppSot) },
];

export const METRICAS_FEITO_CEDIDO = METRICAS.map((m) => ({ id: m.id, rotulo: m.rotulo }));

const media = (vals: number[]): number | null => {
  if (!vals.length) return null;
  return +(vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(2);
};

/**
 * Monta as linhas de Feito × Cedido para o confronto.
 *
 * Casa e Fora vêm do histórico de cada time (mais recente primeiro, a ordem de
 * `getTeamHistory`). A "vantagem" compara o que o time produz com o que o outro
 * cede: `edge = feito / max(cede, 0.5)`; quem tiver o maior edge leva a métrica.
 */
export function resumoFeitoCedido(
  casa: JogoFeitoCedido[] | null | undefined,
  fora: JogoFeitoCedido[] | null | undefined,
): LinhaFeitoCedido[] {
  const ch = casa ?? [];
  const fh = fora ?? [];

  return METRICAS.map((m) => {
    const casaFeito = media(ch.map(m.feito).filter((v): v is number => v != null));
    const casaCede = media(ch.map(m.cede).filter((v): v is number => v != null));
    const foraFeito = media(fh.map(m.feito).filter((v): v is number => v != null));
    const foraCede = media(fh.map(m.cede).filter((v): v is number => v != null));

    const amostraCasa = ch.filter((g) => m.feito(g) != null).length;
    const amostraFora = fh.filter((g) => m.feito(g) != null).length;

    // Vantagem: casa ataca contra o que o fora cede; fora ataca contra o que a casa cede.
    const edgeCasa = casaFeito != null && foraCede != null ? casaFeito / Math.max(foraCede, 0.5) : null;
    const edgeFora = foraFeito != null && casaCede != null ? foraFeito / Math.max(casaCede, 0.5) : null;

    let vantagem: "casa" | "fora" | null = null;
    if (edgeCasa != null && edgeFora != null) vantagem = edgeCasa === edgeFora ? null : edgeCasa > edgeFora ? "casa" : "fora";
    else if (edgeCasa != null) vantagem = "casa";
    else if (edgeFora != null) vantagem = "fora";

    return {
      metrica: m.id,
      rotulo: m.rotulo,
      casa: { feito: casaFeito, cede: casaCede, amostra: amostraCasa },
      fora: { feito: foraFeito, cede: foraCede, amostra: amostraFora },
      vantagem,
    };
  });
}
