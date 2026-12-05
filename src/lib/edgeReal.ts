/**
 * EDGE REAL — "VS Mercado". Módulo PURO (sem db, sem fetch, sem next).
 *
 * ## O que este arquivo faz (e o que ele NÃO faz)
 *
 * Compara a probabilidade do NOSSO modelo (Dixon-Coles, `model.ts`) com a
 * probabilidade implícita na **odd da Pinnacle** e devolve a diferença em
 * pontos percentuais.
 *
 *   Pinnacle 1.85  →  implícita 54,1%
 *   Modelo         →  62,0%
 *   Edge           →  +7,9 p.p.
 *
 * Ele **não** promete lucro, não calcula stake e não inventa mercado: mercado
 * sem odd da Pinnacle simplesmente não aparece (§`mercadosComEdge`). O EV com
 * stake é de `valueBet`/`opportunitiesEngine`; aqui é só a leitura crua da
 * divergência, para o usuário ver de onde o número saiu.
 *
 * ## Duas honestidades embutidas
 *
 * 1. A implícita é **bruta** (1/odd): inclui a margem da casa. Ou seja, o edge
 *    publicado aqui é o **pior caso** — de-vig só aumentaria a diferença. A UI
 *    diz isso em texto, não esconde.
 * 2. O **movimento** da linha (abertura → atual) é delegado a
 *    `mercadoDivergencia.ts`, que é quem sabe transformar fuga de linha em
 *    desconto de TRUST. Sem as duas pontas, o campo fica neutro — nunca
 *    assumimos "mercado confirmou".
 */
import { divergenciaDeMercado, type DivergenciaMercado } from "./mercadoDivergencia";

/** Probabilidades que o modelo entrega e que têm âncora na Pinnacle. */
export type ProbsModelo = {
  home: number;
  draw: number;
  away: number;
  over25: number;
  btts: number;
};

export type MercadoEdge = {
  /** Id do vocabulário de valor: `home` | `draw` | `away` | `over25` | `btts`. */
  id: keyof ProbsModelo;
  rotulo: string;
  /** Probabilidade do nosso modelo, em % (1 casa). */
  probModelo: number;
  /** Odd de referência (Pinnacle). */
  odd: number;
  /** 1/odd em % — bruta, com margem. */
  implicita: number;
  /** probModelo − implicita, em p.p. (1 casa). Positivo = modelo acima do preço. */
  edgePP: number;
  /** `true` quando o edge passa do limiar de publicação. */
  temValor: boolean;
  /** Leitura do movimento da linha (abertura × atual) — pode vir neutra. */
  divergencia: DivergenciaMercado;
};

/** Edge mínimo para a UI marcar a linha como "valor" (abaixo é ruído de arredondamento). */
export const LIMIAR_EDGE_PP = 2;

const ROTULOS: Record<keyof ProbsModelo, string> = {
  home: "Vitória da casa",
  draw: "Empate",
  away: "Vitória de fora",
  over25: "Mais de 2.5 gols",
  btts: "Ambas marcam",
};

const ORDEM: readonly (keyof ProbsModelo)[] = ["home", "draw", "away", "over25", "btts"];

const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Um mercado: modelo × odd. `null` quando falta odd válida ou probabilidade —
 * é a mesma regra de ouro do resto do produto (ausência não vira zero).
 */
export function edgeDoMercado(entrada: {
  id: keyof ProbsModelo;
  probModelo: number;
  odd: number | null | undefined;
  abertura?: number | null;
}): MercadoEdge | null {
  const { probModelo, odd } = entrada;
  if (!Number.isFinite(probModelo) || probModelo <= 0 || probModelo >= 1) return null;
  if (odd == null || !Number.isFinite(odd) || odd <= 1.01) return null;

  const implicita = r1((1 / odd) * 100);
  const probPct = r1(probModelo * 100);
  const edgePP = r1(probPct - implicita);

  return {
    id: entrada.id,
    rotulo: ROTULOS[entrada.id],
    probModelo: probPct,
    odd,
    implicita,
    edgePP,
    temValor: edgePP >= LIMIAR_EDGE_PP,
    divergencia: divergenciaDeMercado(
      entrada.abertura != null ? { abertura: entrada.abertura, atual: odd } : null,
      probModelo,
      odd,
    ),
  };
}

/**
 * Monta a lista de mercados com âncora. `odds` é `id → odd` (só Pinnacle);
 * id ausente ou nulo = mercado fora, sem placeholder.
 *
 * Ordena por edge decrescente para o card abrir no que importa.
 */
export function mercadosComEdge(
  probs: ProbsModelo | null | undefined,
  odds: Partial<Record<keyof ProbsModelo, number | null>>,
  aberturas?: Partial<Record<keyof ProbsModelo, number | null>>,
): MercadoEdge[] {
  if (!probs) return [];
  const out: MercadoEdge[] = [];
  for (const id of ORDEM) {
    const m = edgeDoMercado({
      id,
      probModelo: probs[id],
      odd: odds[id] ?? null,
      abertura: aberturas?.[id] ?? null,
    });
    if (m) out.push(m);
  }
  return out.sort((a, b) => b.edgePP - a.edgePP);
}

/** O melhor edge da lista (o que o card destaca), ou `null` quando não há nenhum. */
export function melhorEdge(lista: readonly MercadoEdge[]): MercadoEdge | null {
  return lista.length ? lista[0] : null;
}

/**
 * Frase de rodapé — o argumento de método, sem citar concorrente.
 *
 * Dizer "nós não importamos probabilidade de odd de fechamento" é verificável
 * no nosso código (`model.ts` calcula λ e Dixon-Coles; a odd entra como
 * referência de EV). Apelidar um concorrente na tela, não: comparação nomeada
 * exige prova pública e vira passivo jurídico (CONAR) sem ganho de conversão.
 */
export const NOTA_METODO =
  "Probabilidade vem do nosso Dixon-Coles (λ com gols + xG); a odd da Pinnacle entra só como preço de referência. Nada de probabilidade importada de odd de fechamento.";
