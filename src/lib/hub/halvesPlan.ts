import type { HalvesLado } from "@/db/schema";

/**
 * Núcleo PURO do sync de 1º/2º tempo (sem banco, sem rede).
 *
 * Fica separado do `halvesSync.ts` (que importa `@/db` e o fornecedor) para
 * poder ser testado no runner unitário sem subir banco nem HTTP — mesma
 * divisão usada no resto do projeto (ex.: `feitoCedido.ts` × rota).
 */

/** O que o fornecedor devolve por evento (os dois tempos, independentes). */
export type HalvesPar = {
  firstHalf: HalvesLado | null;
  secondHalf: HalvesLado | null;
};

/** Candidato já resolvido a partir do Hub (ids de fonte + times). */
export type CandidatoHalves = {
  fixtureId: number;
  espnId: string;
  /** Vazio quando o Hub nunca viu este jogo na Bzzoiro — o sync resolve pelo nome. */
  bzzoiroEventId: string;
  league: string;
  matchDate: Date | null;
  homeEspnId: string;
  awayEspnId: string;
  /**
   * Nomes usados só para ACHAR o evento na Bzzoiro (`bzFindEventId`) quando
   * `bzzoiroEventId` está vazio. Não entram na linha gravada.
   */
  homeName?: string;
  awayName?: string;
};

/** Linha pronta para `INSERT` em `match_halves_cache`. */
export type LinhaHalves = {
  id: string;
  espnId: string;
  fixtureId: number;
  bzzoiroEventId: string;
  homeEspnId: string;
  awayEspnId: string;
  league: string;
  matchDate: Date | null;
  firstHalf: HalvesLado | null;
  secondHalf: HalvesLado | null;
  source: string;
  fetchedAt: Date;
};

/**
 * Chave primária da linha: `espn:<id>` quando o jogo existe na ESPN (é o que
 * permite o join com o histórico do time), senão `bz:<id>`. Sem nenhum dos
 * dois não há chave — devolve string vazia e o chamador deve descartar.
 */
export function chaveHalves(
  espnId: string | null | undefined,
  bzzoiroEventId: string | null | undefined,
): string {
  const e = String(espnId ?? "").trim();
  if (e) return `espn:${e}`;
  const b = String(bzzoiroEventId ?? "").trim();
  return b ? `bz:${b}` : "";
}

/**
 * Monta a linha de cache a partir do candidato + resposta do fornecedor.
 * Determinística (o `agora` é injetável) para poder ser testada.
 */
export function montarLinhaHalves(
  c: CandidatoHalves,
  res: HalvesPar,
  agora: Date = new Date(),
): LinhaHalves {
  return {
    id: chaveHalves(c.espnId, c.bzzoiroEventId),
    espnId: String(c.espnId).trim(),
    fixtureId: c.fixtureId,
    bzzoiroEventId: String(c.bzzoiroEventId).trim(),
    homeEspnId: String(c.homeEspnId ?? "").trim(),
    awayEspnId: String(c.awayEspnId ?? "").trim(),
    league: String(c.league ?? ""),
    matchDate: c.matchDate ?? null,
    firstHalf: res.firstHalf ?? null,
    secondHalf: res.secondHalf ?? null,
    source: "bzzoiro",
    fetchedAt: agora,
  };
}

/**
 * Executa `tarefa` sobre os itens com no máximo `limite` em voo ao mesmo tempo.
 *
 * Para quando `deveParar()` vira `true` (orçamento de tempo do cron): os itens
 * ainda não iniciados NÃO são executados, e é por isso que devolvemos quantos
 * de fato rodaram — o chamador usa a diferença para contar "pulados".
 *
 * Erro de um item não derruba o lote: a `tarefa` é responsável por contabilizar
 * as próprias falhas. Aqui o erro só encerra aquele operário.
 */
export async function executarComConcorrencia<T>(
  itens: readonly T[],
  limite: number,
  tarefa: (item: T, indice: number) => Promise<void>,
  deveParar: () => boolean = () => false,
): Promise<number> {
  const total = itens.length;
  if (total === 0) return 0;
  const n = Math.min(Math.max(1, Math.floor(limite) || 1), total);
  let proximo = 0;
  let executados = 0;

  async function operario(): Promise<void> {
    for (;;) {
      if (deveParar()) return;
      const i = proximo++;
      if (i >= total) return;
      executados++;
      try {
        await tarefa(itens[i], i);
      } catch {
        /* contabilizado dentro da tarefa; não propaga */
      }
    }
  }

  await Promise.all(Array.from({ length: n }, () => operario()));
  return executados;
}
