/**
 * xG OFICIAL (API-Football) — média de gols esperados dos últimos jogos de um time.
 *
 * Fluxo:
 *   1. resolve o ID do time na API-Football pelo nome (`/teams?search=`), com
 *      igualdade EXATA do nome normalizado (sem fuzzy: "Sport" ≠ "Sporting");
 *   2. lê o cache no Neon (`team_xg_cache`, TTL 24h) — primeiro pelo nome
 *      normalizado (índice `team_xg_cache_norm_idx`) e depois pela chave;
 *   3. se vencido, puxa os últimos fixtures e o xG de cada um
 *      (`/fixtures/statistics` → type "expected_goals");
 *   4. grava no cache e devolve `{ xgFor, xgAgainst, sample }`.
 *
 * CASCATA (ordem e justificativa em `xgCascade.ts`): Understat -> API-Football
 * -> SportMonks -> ESPN estimado. O cálculo por partida da API-Football segue
 * morando aqui; o Understat vem de `understatStore` (cache de 12h no Neon) e o
 * SportMonks tenta o include `xgfixture`. `getXgOficial` é o ponto de entrada
 * da cascata: devolve o primeiro xG MEDIDO que responder.
 *
 * Qualquer falha (time não encontrado, cota, rede) devolve `null` — quem chama
 * cai no xG estimado da ESPN. Este módulo NÃO importa o motor, só provê o dado.
 * Nada é estimado aqui: o nome de outro clube nunca vira xG deste.
 */
import { db } from "@/db";
import { teamXgCache } from "@/db/schema";
import { eq } from "drizzle-orm";
import { afFetch, smFetch } from "./providers";
import { cached } from "./cache";
import { acharTime } from "./understat";
import { lerUnderstatComCache } from "./understatStore";
import {
  ligaUnderstatPara,
  rodarCascataXg,
  temporadaUnderstat,
  type XgFonte,
  type XgValor,
} from "./xgCascade";

const TTL_MS = 24 * 60 * 60 * 1000;
/** Quantos jogos recentes entram na média de xG oficial. */
export const XG_AMOSTRA = 5;

export type XgOficial = {
  xgFor: number;
  xgAgainst: number;
  sample: number;
  /**
   * Quem entregou o número. `understat`/`api-football`/`sportmonks` são xG
   * MEDIDO; `espn` é estimado por chutes. O tipo mora em `xgCascade.ts` para
   * os dois módulos não divergirem com o tempo.
   */
  source: XgFonte;
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

/** Valor de "expected_goals" nas estatísticas de um time de uma partida. */
function xgDoBox(box: any): number | null {
  for (const s of box?.statistics || []) {
    const ty = String(s?.type ?? "").toLowerCase();
    if (ty.includes("expected goals") || ty === "xg") {
      const v = Number(String(s?.value ?? "").replace("%", "").replace(",", "."));
      return Number.isFinite(v) ? v : null;
    }
  }
  return null;
}

/** Resolve `{ id, name }` do time na API-Football pelo nome (cache 24h em memória). */
async function resolverTime(nome: string): Promise<{ id: number; name: string } | null> {
  const alvo = norm(nome);
  if (!alvo) return null;
  return cached(`xgteam:${alvo}`, TTL_MS, async () => {
    const d = await afFetch(`/teams?search=${encodeURIComponent(nome)}`, TTL_MS);
    const arr: any[] = d?.response || [];
    /* SÓ nome normalizado idêntico. A busca da API-Football devolve times
       parecidos ("Sport" → "Sporting CP", "Real Madrid" → "Real Madrid
       Castilla"); aceitar o primeiro parcial colava o xG de OUTRO clube no
       modelo. Sem igualdade exata o time fica sem xG oficial — e o motor segue
       com o xG estimado da ESPN, que é o fallback honesto. */
    const exato = arr.find((x) => norm(String(x?.team?.name ?? "")) === alvo);
    const t = exato?.team;
    return t ? { id: Number(t.id), name: String(t.name) } : null;
  });
}

/** Média de xG oficial (a favor e contra) dos últimos jogos. `null` = indisponível. */
export async function getXgOficialCache(nomeTime: string): Promise<XgOficial | null> {
  return lerCachePorNome(nomeTime);
}

/**
 * Lê do cache do Neon apenas pelo nome do time (nenhuma chamada de API).
 *
 * A busca é um `WHERE` indexado (`team_xg_cache_norm_idx`) sobre o nome
 * normalizado — antes esta função trazia a tabela INTEIRA (`db.select()`
 * sem filtro) e comparava linha por linha em JS, duas vezes por jogo
 * analisado.
 *
 * Correspondência é EXATA: sem `includes()`. "Sport" não pega "Sporting",
 * "Real Madrid" não pega "Real Madrid Castilla". Time sem linha exata → `null`
 * (indisponível), e o motor cai para o xG estimado da ESPN em vez de usar
 * número de outro clube.
 */
async function lerCachePorNome(nomeTime: string): Promise<XgOficial | null> {
  try {
    const alvo = norm(nomeTime);
    if (!alvo) return null;
    const [row] = await db
      .select()
      .from(teamXgCache)
      .where(eq(teamXgCache.teamNameNorm, alvo))
      .limit(1);
    if (!row) return null;
    if (Date.now() - new Date(row.fetchedAt).getTime() >= TTL_MS) return null;
    return {
      xgFor: Number(row.xgFor),
      xgAgainst: Number(row.xgAgainst),
      sample: Number(row.sample),
      source: "api-football",
    };
  } catch {
    return null;
  }
}
/**
 * Fornecedor 2 da cascata: xG medido pela API-Football, jogo a jogo.
 *
 * Não é exportado: quem chama usa `getXgOficial`, que roda a cascata inteira.
 * Fica como função separada para a ordem de tentativa morar em um lugar só
 * (`xgCascade.ts`) e este arquivo continuar sendo "API-Football puro".
 */
async function xgApiFootball(nomeTime: string): Promise<XgOficial | null> {
  try {
    // 0) cache-first por nome: time já cacheado não gasta chamada de API.
    const emCache = await lerCachePorNome(nomeTime);
    if (emCache) return emCache;

    const time = await resolverTime(nomeTime);
    if (!time || !Number.isFinite(time.id)) return null;

    // 1) cache no Neon (24h)
    try {
      const [row] = await db
        .select()
        .from(teamXgCache)
        .where(eq(teamXgCache.teamId, String(time.id)))
        .limit(1);
      if (row && Date.now() - new Date(row.fetchedAt).getTime() < TTL_MS) {
        /* Linha antiga (de antes da coluna normalizada) volta a ser encontrável
           pelo nome: preenche `team_name_norm` de forma best-effort. Sem isto a
           linha ficaria invisível para `lerCachePorNome` até o TTL virar. */
        if (!row.teamNameNorm) {
          try {
            await db
              .update(teamXgCache)
              .set({ teamNameNorm: norm(row.teamName || time.name) })
              .where(eq(teamXgCache.teamId, String(time.id)));
          } catch {
            /* cache é otimização: falha não invalida o resultado */
          }
        }
        return {
          xgFor: Number(row.xgFor),
          xgAgainst: Number(row.xgAgainst),
          sample: Number(row.sample),
          source: "api-football",
        };
      }
    } catch {
      /* banco indisponível → segue para a API */
    }

    // 2) últimos jogos do time
    const fx = await afFetch(`/fixtures?team=${time.id}&last=${XG_AMOSTRA}`, TTL_MS);
    const ids: number[] = (fx?.response || [])
      .map((f: any) => Number(f?.fixture?.id))
      .filter((n: number) => Number.isFinite(n) && n > 0);
    if (!ids.length) return null;

    // 3) xG de cada jogo
    const boxes = await Promise.all(
      ids.map((id) => afFetch(`/fixtures/statistics?fixture=${id}`, TTL_MS).catch(() => null)),
    );
    let somaFor = 0, somaContra = 0, n = 0;
    for (const b of boxes) {
      const lados: any[] = b?.response || [];
      if (lados.length < 2) continue;
      const meu = lados.find((x) => String(x?.team?.id) === String(time.id)) || lados[0];
      const outro = lados.find((x) => String(x?.team?.id) !== String(time.id)) || lados[1];
      const xf = xgDoBox(meu), xa = xgDoBox(outro);
      if (xf == null || xa == null) continue;
      somaFor += xf;
      somaContra += xa;
      n++;
    }
    if (!n) return null;

    const out: XgOficial = {
      xgFor: +(somaFor / n).toFixed(3),
      xgAgainst: +(somaContra / n).toFixed(3),
      sample: n,
      source: "api-football",
    };

    // 4) grava no cache (best-effort)
    try {
      await db
        .insert(teamXgCache)
        .values({
          teamId: String(time.id),
          teamName: time.name,
          // Chave de busca: MESMA normalização usada na leitura.
          teamNameNorm: norm(time.name),
          xgFor: out.xgFor,
          xgAgainst: out.xgAgainst,
          sample: n,
          source: "api-football",
          fetchedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: teamXgCache.teamId,
          set: {
            teamName: time.name,
            teamNameNorm: norm(time.name),
            xgFor: out.xgFor,
            xgAgainst: out.xgAgainst,
            sample: n,
            source: "api-football",
            fetchedAt: new Date(),
          },
        });
    } catch {
      /* cache é otimização: falha não invalida o resultado */
    }

    return out;
  } catch {
    return null;
  }
}

/* =======================================================================
   FORNECEDORES DA CASCATA
   ======================================================================= */

/**
 * Fornecedor 1: Understat (top-6 europeu). Cache de 12h no Neon.
 *
 * Casa o time por nome EXATO normalizado dentro da tabela da temporada. Se o
 * time não estiver na liga informada (recém-promovido, nome divergente),
 * devolve `null` e a cascata segue — nunca pega o xG de outro clube.
 */
async function xgUnderstat(
  nomeTime: string,
  liga: string | null | undefined
): Promise<XgOficial | null> {
  const slug = ligaUnderstatPara(liga);
  if (!slug) return null;
  const times = await lerUnderstatComCache(slug, temporadaUnderstat());
  if (!times?.length) return null;
  const time = acharTime(times, nomeTime);
  if (!time) return null;
  return {
    xgFor: time.xgFor,
    xgAgainst: time.xgAgainst,
    sample: time.jogos,
    source: "understat",
  };
}

/**
 * Fornecedor 3: SportMonks, include `xgfixture`.
 *
 * Só funciona em plano que inclui xG — no plano atual a API responde
 * `403 You do not have access to the 'xgfixture' include` e a função devolve
 * `null` (a cascata cai para a ESPN). Fica implementada porque a conta pode
 * subir de plano sem nenhuma mudança de código.
 */
async function xgSportmonks(nomeTime: string): Promise<XgOficial | null> {
  const alvo = norm(nomeTime);
  if (!alvo) return null;

  return cached(`xgSM:${alvo}`, TTL_MS, async () => {
    const busca = await smFetch(`/teams?search=${encodeURIComponent(nomeTime)}`, TTL_MS);
    const times: any[] = busca?.data || [];
    const exato = times.find((t: any) => norm(String(t?.name ?? "")) === alvo);
    if (!exato?.id) return null;

    /* Últimos jogos do time com o xG de cada um (`xgfixture` traz
       `{ participant_id, value }` por lado). */
    const fx = await smFetch(
      `/fixtures?filters=fixtureParticipants:${exato.id}&include=xgfixture&per_page=10`,
      TTL_MS
    );
    const jogos: any[] = fx?.data || [];
    let somaFor = 0;
    let somaContra = 0;
    let n = 0;
    for (const j of jogos) {
      const linhas: any[] = j?.xgfixture || [];
      if (!linhas.length) continue;
      const meu = linhas.find((l: any) => String(l?.participant_id) === String(exato.id));
      const outro = linhas.find((l: any) => String(l?.participant_id) !== String(exato.id));
      const xf = Number(meu?.value);
      const xa = Number(outro?.value);
      if (!Number.isFinite(xf) || !Number.isFinite(xa)) continue;
      somaFor += xf;
      somaContra += xa;
      n++;
    }
    if (!n) return null;
    return {
      xgFor: +(somaFor / n).toFixed(3),
      xgAgainst: +(somaContra / n).toFixed(3),
      sample: n,
      source: "sportmonks" as const,
    };
  });
}

/**
 * xG do time pela CASCATA SUPREMA (Understat -> API-Football -> SportMonks).
 *
 * A ESPN é a quarta fonte, mas NÃO mora aqui: o xG estimado por chutes já vem
 * anexado ao histórico (`xgEst`, em `lib/espn.ts`) e o motor o usa quando esta
 * função devolve `null`. Duplicar a estimativa aqui só criaria um segundo
 * número discordando do primeiro.
 *
 * `liga` é opcional para não quebrar chamadas antigas; sem ela o Understat é
 * pulado (ele precisa da liga para montar a URL).
 */
/**
 * Adaptador `XgOficial -> XgValor`.
 *
 * São dois tipos com propósitos diferentes e de propósito: `XgOficial` é o que
 * este módulo sempre devolveu (`source`), `XgValor` é a moeda da cascata
 * (`fonte` + `estimado`). Converter aqui, explicitamente, mantém a fronteira
 * visível — em vez de afrouxar um dos tipos para "qualquer coisa com xgFor".
 */
const paraValor = (v: XgOficial | null): XgValor | null =>
  v ? { xgFor: v.xgFor, xgAgainst: v.xgAgainst, sample: v.sample, fonte: v.source, estimado: false } : null;

export async function getXgOficial(
  nomeTime: string,
  liga?: string | null
): Promise<XgOficial | null> {
  const viaUnderstat = async () => paraValor(await xgUnderstat(nomeTime, liga));
  const viaApi = async () => paraValor(await xgApiFootball(nomeTime));
  const viaSm = async () => paraValor(await xgSportmonks(nomeTime));

  const r = await rodarCascataXg([
    {
      nome: "understat",
      rotulo: "Understat",
      disponivel: () => !!ligaUnderstatPara(liga),
      buscar: viaUnderstat,
    },
    {
      nome: "api-football",
      rotulo: "API-Football",
      disponivel: () => true,
      buscar: viaApi,
    },
    {
      nome: "sportmonks",
      rotulo: "SportMonks",
      disponivel: () => true,
      buscar: viaSm,
    },
  ]);

  if (!r.data) return null;
  return {
    xgFor: r.data.xgFor,
    xgAgainst: r.data.xgAgainst,
    sample: r.data.sample,
    source: r.data.fonte,
  };
}
