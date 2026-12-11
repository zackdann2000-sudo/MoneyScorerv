/**
 * Store do Understat no Neon (tabela `understat_cache`, TTL 12h).
 *
 * POR QUE FORA DO `understat.ts`: aquele módulo é puro/transportável e roda em
 * teste unitário sem banco. Este aqui importa `@/db`, então fica separado — é o
 * mesmo corte que o projeto já usa em `apitou/fonte.ts` vs `apitou/store.ts`.
 *
 * COMPORTAMENTO EM FALHA: qualquer erro de banco é engolido e a função devolve
 * `null`, deixando a cascata seguir para a próxima fonte. O Understat nunca
 * derruba uma análise por causa de cache.
 */
import { db } from "@/db";
import { understatCache } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  getUnderstatXG,
  bloquearUnderstat,
  understatBloqueado,
  MANUTENCAO_MS,
  type UnderstatPlayer,
  type UnderstatTeam,
} from "./understat";
import { cacheVencido, temporadaUnderstat } from "./xgCascade";

const chave = (liga: string, season: number) => `${liga}:${season}`;

/* =======================================================================
   CIRCUIT BREAKER PERSISTIDO (Neon)
   -----------------------------------------------------------------------
   O breaker em memória (`understat.ts`) só vale para o processo atual. Na
   Vercel cada lambda nasce com a memória zerada, então o flag também vai
   para `understat_cache`, numa linha reservada (`id = "__breaker"`).

   Leitura: linha com `bloqueadoAte` no futuro → pula o Understat inteiro.
   Escrita: qualquer falha é engolida — o breaker é OTIMIZAÇÃO, nunca pré-
   requisito de uma análise.
   ======================================================================= */

const ID_BREAKER = "__breaker";

/** O Understat está bloqueado (memória OU Neon)? */
async function breakerAtivo(): Promise<boolean> {
  if (understatBloqueado()) return true;
  try {
    const [row] = await db.select().from(understatCache).where(eq(understatCache.id, ID_BREAKER)).limit(1);
    const ate = Number((row?.data as { bloqueadoAte?: number } | undefined)?.bloqueadoAte ?? 0);
    if (!Number.isFinite(ate) || ate <= Date.now()) return false;
    /* Propaga o vencimento do banco para a memória deste processo. */
    bloquearUnderstat(ate);
    return true;
  } catch {
    return false;
  }
}

/** Persiste o breaker por `MANUTENCAO_MS` (1h). Best-effort. */
async function gravarBreaker(): Promise<void> {
  const ate = Date.now() + MANUTENCAO_MS;
  try {
    await db
      .insert(understatCache)
      .values({ id: ID_BREAKER, league: "understat", season: 0, data: { bloqueadoAte: ate }, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: understatCache.id,
        set: { data: { bloqueadoAte: ate }, updatedAt: new Date() },
      });
  } catch {
    /* cache é otimização: falha na gravação não invalida nada */
  }
}

/*
 * Jogadores e times vêm do MESMO HTML, mas são cacheados em LINHAS separadas
 * (`EPL:2025` e `EPL:2025:players`).
 *
 * Por quê: a tabela de times tem ~20 linhas e a de jogadores ~500. Guardar as
 * duas coisas na mesma linha forçaria toda leitura de time a trafegar meio
 * megabyte de jogadores do Neon para a lambda — e a maioria das chamadas só
 * quer o time. Duas linhas, cada uma com o seu tamanho, e as duas com o mesmo
 * TTL de 12h.
 */
const chaveJogadores = (liga: string, season: number) => `${chave(liga, season)}:players`;

/**
 * Lê a tabela do Understat com cache de 12h.
 *
 * Ordem:
 *   1. linha fresca no Neon  -> devolve sem tocar na rede;
 *   2. linha vencida existe  -> tenta refetch; se falhar, devolve a VENCIDA
 *      (dado de 13h atrás é melhor que nenhum, e o chamador sabe a idade);
 *   3. nada no banco         -> baixa e grava.
 */
export async function lerUnderstatComCache(
  liga: string,
  season: number = temporadaUnderstat()
): Promise<UnderstatTeam[] | null> {
  const id = chave(liga, season);

  let vencida: UnderstatTeam[] | null = null;
  try {
    const [row] = await db.select().from(understatCache).where(eq(understatCache.id, id)).limit(1);
    if (row) {
      const dados = row.data as UnderstatTeam[];
      if (Array.isArray(dados) && dados.length) {
        if (!cacheVencido(row.updatedAt)) return dados;
        vencida = dados;
      }
    }
  } catch {
    /* banco indisponível: segue para a rede */
  }

  /* Manutenção recente (memória ou Neon): não gasta requisição. Devolve o
     dado vencido se existir; senão `null` e a cascata segue para a
     API-Football imediatamente. */
  if (await breakerAtivo()) return vencida;

  const fresco = await getUnderstatXG(liga, season);
  if (!fresco?.times.length) {
    /* `getUnderstatXG` liga o breaker em memória ao ver a página de
       manutenção; replicamos no Neon para as outras lambdas. */
    if (understatBloqueado()) await gravarBreaker();
    return vencida;
  }

  try {
    await db
      .insert(understatCache)
      .values({ id, league: liga, season, data: fresco.times, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: understatCache.id,
        set: { data: fresco.times, updatedAt: new Date() },
      });
  } catch {
    /* cache é otimização: falha na gravação não invalida o dado recém-baixado */
  }

  return fresco.times;
}

/**
 * Jogadores do Understat com cache de 12h (mesma política de `lerUnderstatComCache`).
 *
 * Um fetch só alimenta os dois caches quando chamado: se o cache de times estiver
 * fresco, ele já foi escrito pelo irmão e o de jogadores também. Quando só o de
 * jogadores falta (cenário de primeira execução), refazemos a página uma vez.
 */
export async function lerUnderstatJogadoresComCache(
  liga: string,
  season: number = temporadaUnderstat()
): Promise<UnderstatPlayer[] | null> {
  const id = chaveJogadores(liga, season);

  let vencida: UnderstatPlayer[] | null = null;
  try {
    const [row] = await db.select().from(understatCache).where(eq(understatCache.id, id)).limit(1);
    if (row) {
      const dados = row.data as UnderstatPlayer[];
      if (Array.isArray(dados) && dados.length) {
        if (!cacheVencido(row.updatedAt)) return dados;
        vencida = dados;
      }
    }
  } catch {
    /* banco indisponível: segue para a rede */
  }

  if (await breakerAtivo()) return vencida;

  const fresco = await getUnderstatXG(liga, season);
  if (!fresco?.jogadores.length) {
    if (understatBloqueado()) await gravarBreaker();
    return vencida;
  }

  try {
    await db
      .insert(understatCache)
      .values({ id, league: liga, season, data: fresco.jogadores, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: understatCache.id,
        set: { data: fresco.jogadores, updatedAt: new Date() },
      });
  } catch {
    /* cache é otimização */
  }

  return fresco.jogadores;
}

/** Só o cache, sem rede — para telas que não podem esperar um request externo. */
export async function lerUnderstatDoCache(liga: string, season: number): Promise<UnderstatTeam[] | null> {
  try {
    const [row] = await db
      .select()
      .from(understatCache)
      .where(eq(understatCache.id, chave(liga, season)))
      .limit(1);
    const dados = row?.data as UnderstatTeam[] | undefined;
    return Array.isArray(dados) && dados.length ? dados : null;
  } catch {
    return null;
  }
}
