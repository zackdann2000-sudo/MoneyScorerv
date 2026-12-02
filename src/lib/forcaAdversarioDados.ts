/**
 * Força do adversário — camada de DADOS (ESPN pública, cacheada).
 *
 * Alimenta o Fator de Ajuste do Adversário (`forcaAdversario.ts`) com a
 * classificação real de cada liga: pontos por jogo normalizados entre o lanterna
 * e o líder DAQUELA liga. Não existe média de liga inventada nem força
 * "estimada": se a tabela não veio, o mapa sai vazio e o motor não ajusta nada.
 *
 * Custo: uma chamada pública ao endpoint de standings da ESPN por liga, com TTL
 * de 6h (classificação muda devagar). É o MESMO endpoint que a aba de tabela já
 * usa — sem API paga, sem cota da API-Football/Football-Data.
 */
import { fetchJson } from "./cache";
import { forcasDaTabela, forcaDoTime, type LinhaTabela, type MapaForcas } from "./forcaAdversario";

const TTL_FORCAS_MS = 6 * 60 * 60 * 1000;

const VAZIO: MapaForcas = { porId: new Map(), porNome: new Map(), times: 0, minPPG: null, maxPPG: null };

/** true quando o mapa tem times suficientes para ajustar alguma coisa. */
export function mapaUtil(mapa: MapaForcas | null | undefined): mapa is MapaForcas {
  return !!mapa && mapa.times > 0 && mapa.porId.size + mapa.porNome.size > 0;
}

/**
 * Classificação da liga → mapa de forças (0..1). Falha em qualquer ponto
 * (rede, formato, liga sem tabela) devolve mapa vazio — o chamador segue sem
 * ajuste, nunca com número inventado.
 */
export async function getForcasDaLiga(league: string): Promise<MapaForcas> {
  try {
    const data = await fetchJson(
      `https://site.api.espn.com/apis/v2/sports/soccer/${league}/standings`,
      {},
      TTL_FORCAS_MS,
      `forcas-adversario-${league}`,
    );
    const grupos: any[] = data?.children || [];
    const linhas: LinhaTabela[] = [];
    for (const g of grupos) {
      for (const en of g?.standings?.entries || []) {
        const st = (n: string) => en?.stats?.find((s: any) => s.name === n)?.value;
        linhas.push({
          teamId: en?.team?.id ? String(en.team.id) : undefined,
          name: String(en?.team?.displayName || en?.team?.name || ""),
          gp: Number(st("gamesPlayed") ?? 0),
          pts: Number(st("points") ?? 0),
        });
      }
    }
    return linhas.length ? forcasDaTabela(linhas) : VAZIO;
  } catch {
    return VAZIO;
  }
}

/**
 * Forças alinhadas a uma série de jogos (índice 0 = mais recente), prontas
 * para `vereditar({ homeForcas, awayForcas })`.
 *
 * O jogo só entra com força quando o histórico traz o ADVERSÁRIO daquele jogo:
 * usar o próprio time seria circular.
 */
export function forcasDosJogos(
  games: readonly { opp?: { id?: string | null; name?: string | null } | null }[] | null | undefined,
  mapa: MapaForcas | null | undefined,
): (number | null)[] {
  if (!games || !mapaUtil(mapa)) return [];
  return games.map((g) => forcaDoTime(mapa, g?.opp || null));
}
