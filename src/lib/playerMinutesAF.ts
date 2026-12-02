/**
 * MINUTOS DO JOGADOR — camada de DADOS (API-Football + cache 24h).
 *
 * Complemento ADITIVO do card "Últimos 10": o ESPN não publica minutos por
 * atleta, então o card mostrava "Indisponível". Aqui buscamos
 * `statistics[0].games.minutes` na API-Football e guardamos por TIME em
 * `player_props_cache` (chave com prefixo `afmin:`), TTL de 24h.
 *
 * Regra de cota (plano Free da API-Football é apertado):
 *  - uma linha de cache por time serve TODOS os jogadores e TODOS os cards;
 *  - a API só é chamada quando o cache do time expirou (24h);
 *  - `AF_MINUTOS_DISABLED=1` desliga tudo;
 *  - erro/cota estourada → `null`, e a UI segue com "Indisponível".
 *
 * Nada aqui substitui a Bzzoiro nem o ESPN: é uma terceira fonte, opcional.
 */
import { db } from "@/db";
import { playerPropsCache } from "@/db/schema";
import { eq } from "drizzle-orm";
import { afFetch } from "./providers";
import { resolverTime, ultimosFixtures } from "./playerProps";
import {
  casarMinutos,
  normalizarNome,
  type JogoAlvo,
  type JogoMinutosApi,
  type PayloadMinutos,
} from "./playerMinutes";

const TTL_MS = 24 * 60 * 60 * 1000;
const PREFIXO_CHAVE = "afmin:";

/** Janela MÁXIMA de fixtures coletadas por time (cada jogo = 1 request). */
export const AF_MINUTOS_MAX_JOGOS = Math.max(
  3,
  Math.min(10, Number(process.env.AF_MINUTOS_MAX_JOGOS || 6) || 6),
);

/** Desliga a busca de minutos (mantém tudo em "Indisponível"). */
export const AF_MINUTOS_DISABLED = process.env.AF_MINUTOS_DISABLED === "1";

export type MinutosJogador = {
  /** Minutos alinhados com os jogos enviados (mesma ordem). `null` = sem dado. */
  porJogo: (number | null)[];
  /** De onde veio a resposta: cache de 24h ou chamada nova à API. */
  fonte: "cache" | "api-football";
  /** Quantos jogos do alvo ficaram com minuto preenchido. */
  cobertos: number;
};

/* ------------------------------------------------------------------ *
 * Disjuntor de cota: se a API respondeu "cota/limite", segura as
 * chamadas por alguns minutos em vez de insistir a cada card aberto.
 * ------------------------------------------------------------------ */
const COOLDOWN_MS = 10 * 60 * 1000;
let bloqueadoAte = 0;

/**
 * Erros que pedem PAUSA nas chamadas: cota/limite do dia e também chave
 * inválida/suspensa. Sem isso, um token errado faria o card tentar a API a
 * cada abertura e queimar cota de um plano free de 100 req/dia.
 */
const pareceBloqueio = (msg: string) =>
  /limit|quota|requests|rate|exceed|subscription|token|key|auth|suspend|access|denied|forbidden/i.test(msg);

function bloqueio(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  if (!pareceBloqueio(msg)) return null;
  if (Date.now() >= bloqueadoAte) {
    bloqueadoAte = Date.now() + COOLDOWN_MS;
    console.error(`[playerMinutes] pausando API-Football por ${COOLDOWN_MS / 60000}min: ${msg.slice(0, 160)}`);
  }
  return null;
}

const chaveCache = (nomeTime: string) => `${PREFIXO_CHAVE}${normalizarNome(nomeTime)}`;

/** Lê o cache do time (TTL 24h). `null` quando não existe ou expirou. */
async function lerCache(nomeTime: string): Promise<PayloadMinutos | null> {
  try {
    const key = chaveCache(nomeTime);
    if (key === PREFIXO_CHAVE) return null;
    const [row] = await db.select().from(playerPropsCache).where(eq(playerPropsCache.teamKey, key)).limit(1);
    if (!row) return null;
    if (Date.now() - new Date(row.fetchedAt).getTime() >= TTL_MS) return null;
    const p = (row.payload || {}) as PayloadMinutos;
    if (!Array.isArray(p.jogos) || !p.jogos.length) return null;
    return p;
  } catch {
    return null; // cache é best-effort: banco fora não pode derrubar o card
  }
}

async function gravarCache(nomeTime: string, p: PayloadMinutos) {
  try {
    const key = chaveCache(nomeTime);
    if (key === PREFIXO_CHAVE) return;
    await db
      .insert(playerPropsCache)
      .values({
        teamKey: key,
        teamId: p.teamId,
        teamName: p.teamName,
        sample: p.jogos.length,
        payload: p,
        fetchedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: playerPropsCache.teamKey,
        set: {
          teamId: p.teamId,
          teamName: p.teamName,
          sample: p.jogos.length,
          payload: p,
          fetchedAt: new Date(),
        },
      });
  } catch {
    /* cache é best-effort */
  }
}

/**
 * Coleta os minutos de um time na API-Football.
 *
 * Custo: 1 busca de time + 1 lista de fixtures + 1 `/fixtures/players` por
 * jogo (até `AF_MINUTOS_MAX_JOGOS`). Devolve `null` em qualquer bloqueio —
 * nunca inventa.
 */
async function coletar(nomeTime: string): Promise<PayloadMinutos | null> {
  if (Date.now() < bloqueadoAte) return null;

  try {
    const time = await resolverTime(nomeTime);
    if (!time) return null;

    const achado = await ultimosFixtures(time.id, AF_MINUTOS_MAX_JOGOS);
    if (!achado?.fixtures?.length) return null;

    const jogos: JogoMinutosApi[] = [];
    for (const fx of achado.fixtures) {
      const fid = Number(fx?.fixture?.id);
      const data = String(fx?.fixture?.date ?? "").slice(0, 10);
      if (!fid || !data) continue;

      let d: any;
      try {
        d = await afFetch(`/fixtures/players?fixture=${fid}`, TTL_MS);
      } catch (e) {
        bloqueio(e);
        if (Date.now() < bloqueadoAte) break; // cota/chave: para de gastar requests
        continue; // um jogo sem stats não invalida os outros
      }

      const minutos: Record<string, number> = {};
      for (const tb of d?.response || []) {
        if (String(tb?.team?.id ?? "") !== String(time.id)) continue;
        for (const p of tb?.players || []) {
          const st = (p?.statistics || [])[0];
          const m = Number(st?.games?.minutes);
          // 0 minuto = não entrou: melhor não preencher do que mentir.
          if (!Number.isFinite(m) || m <= 0) continue;
          const chave = normalizarNome(p?.player?.name);
          if (!chave) continue;
          minutos[chave] = m;
        }
      }
      if (!Object.keys(minutos).length) continue;
      jogos.push({ data, fixture: fid, minutos });
    }

    if (!jogos.length) return null;

    const payload: PayloadMinutos = {
      teamId: String(time.id),
      teamName: time.name,
      season: achado.season,
      janela: AF_MINUTOS_MAX_JOGOS,
      jogos,
    };
    await gravarCache(nomeTime, payload);
    return payload;
  } catch (e) {
    // Chave inválida/cota estourada/plano sem /fixtures/players → sem dado.
    bloqueio(e);
    return null;
  }
}

/**
 * Minutos de UM jogador nos jogos pedidos, com cache de 24h por time.
 *
 * `jogos` vem na ordem da tela (mais recente primeiro); a resposta mantém a
 * mesma ordem. `null` quando: recurso desligado, sem nome de time, sem jogos
 * datados, cache vazio e API indisponível/sem cota.
 */
export async function buscarMinutosUltimosJogos(opts: {
  timeNome: string;
  jogadorNome: string;
  jogos: readonly JogoAlvo[];
}): Promise<MinutosJogador | null> {
  if (AF_MINUTOS_DISABLED) return null;

  const timeNome = String(opts.timeNome || "").trim();
  const jogadorNome = String(opts.jogadorNome || "").trim();
  if (!timeNome || !jogadorNome) return null;
  if (!Array.isArray(opts.jogos) || !opts.jogos.length) return null;
  if (!opts.jogos.some((j) => j?.data)) return null;

  const emCache = await lerCache(timeNome);
  const payload = emCache ?? (await coletar(timeNome).catch(() => null));
  if (!payload) return null;

  const porJogo = casarMinutos(opts.jogos, payload, jogadorNome);
  const cobertos = porJogo.filter((m) => m != null).length;
  if (!cobertos) return null;

  return { porJogo, fonte: emCache ? "cache" : "api-football", cobertos };
}
