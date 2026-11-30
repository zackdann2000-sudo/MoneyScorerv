/**
 * LEITURA das páginas `/palpite-futebol-{data}/{mercado}` — servidor apenas.
 *
 * Uma passada de queries por DIA (não por página): 4 SELECTs trazem tudo o que
 * os 7 mercados daquela data precisam, e a montagem em memória é feita pelo
 * módulo puro `seoMercadoMontagem`. Sem isso, o índice faria 7 × 4 = 28
 * consultas para desenhar 7 cards.
 *
 * Nenhuma chamada de fornecedor: se o banco não tem o jogo, a página não
 * publica o jogo. É a mesma regra do `/palpites/{liga}` — a página é ISR, e ISR
 * que depende da ESPN transforma revalidação em timeout.
 *
 * O que NÃO mora aqui: regra de exibição, piso, ordenação e Green/Red. Tudo isso
 * está em `seoMercadoMontagem` (puro, testável sem banco).
 */
import { and, asc, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  hubAnalysis,
  hubFixture,
  hubLeague,
  hubPredictionRow,
  hubTeam,
  hubValueBet,
} from "@/db/hub-schema";
import { preferirAnalise } from "@/lib/hub/amostra";
import {
  dataDaJanela,
  limitesDoDia,
  type JanelaSeo,
  type MercadoSeo,
} from "@/lib/seoMercados";
import {
  montarIndice,
  montarMercado,
  type AnaliseSnap,
  type DiaSnapshot,
  type FixtureSnap,
  type IndiceDados,
  type MercadoDados,
  type PredicaoSnap,
  type ValorSnap,
} from "@/lib/seoMercadoMontagem";

/** Teto de fixtures por dia. Um dia anormal nunca derruba a página. */
const TETO_FIXTURES = 400;

const homeT = alias(hubTeam, "home");
const awayT = alias(hubTeam, "away");

/** Linha candidata de análise — o tipo mínimo que `preferirAnalise` compara. */
type Candidata = {
  id: number;
  fixtureId: number;
  analysisType: string;
  version: number;
  summary: unknown;
  createdAt: Date;
};

export type SnapshotResult = {
  dia: DiaSnapshot;
  /** Preenchido quando a leitura falhou: a página renderiza vazia e a UI avisa. */
  erro: string | null;
};

const vazio = (data: string): DiaSnapshot => ({
  data,
  fixtures: [],
  analises: [],
  predicoes: [],
  valores: [],
});

/**
 * Retrato de um dia: fixtures + última análise de cada jogo + predições + value bets.
 *
 * `agora` entra por parâmetro para o teste e para o sitemap poderem fixar a data;
 * em produção o chamador passa `new Date()`.
 */
export async function carregarDia(janela: JanelaSeo, agora: Date = new Date()): Promise<SnapshotResult> {
  const data = dataDaJanela(janela, agora);
  const limites = limitesDoDia(data);
  if (!limites) return { dia: vazio(data), erro: "data inválida" };

  try {
    const rows = await db
      .select({
        id: hubFixture.id,
        inicio: hubFixture.matchDate,
        liveState: hubFixture.liveState,
        isPostponed: hubFixture.isPostponed,
        homeScoreFt: hubFixture.homeScoreFt,
        awayScoreFt: hubFixture.awayScoreFt,
        ligaId: hubLeague.id,
        liga: hubLeague.name,
        ligaSlug: hubLeague.slug,
        pais: hubLeague.countryName,
        casa: homeT.name,
        fora: awayT.name,
        logoCasa: homeT.logoUrl,
        logoFora: awayT.logoUrl,
      })
      .from(hubFixture)
      .innerJoin(hubLeague, eq(hubLeague.id, hubFixture.leagueId))
      .innerJoin(homeT, eq(homeT.id, hubFixture.homeTeamId))
      .innerJoin(awayT, eq(awayT.id, hubFixture.awayTeamId))
      .where(and(gte(hubFixture.matchDate, limites.de), lt(hubFixture.matchDate, limites.ate)))
      .orderBy(asc(hubFixture.matchDate))
      .limit(TETO_FIXTURES);

    const fixtures: FixtureSnap[] = rows.map((r) => ({
      id: r.id,
      inicio: r.inicio,
      liveState: r.liveState,
      isPostponed: r.isPostponed,
      homeScoreFt: r.homeScoreFt,
      awayScoreFt: r.awayScoreFt,
      ligaId: r.ligaId,
      liga: r.liga,
      ligaSlug: r.ligaSlug,
      pais: r.pais,
      casa: r.casa,
      fora: r.fora,
      logoCasa: r.logoCasa,
      logoFora: r.logoFora,
    }));

    if (!fixtures.length) return { dia: vazio(data), erro: null };

    /* Uma análise "atual" por fixture, com a MESMA régua do job e da tela do
       hub (`preferirAnalise`): versão maior ganha; empate fica com a Final.
       Sem isso a página pode publicar uma análise degenerada antiga. */
    const candidatas = await db
      .select({
        id: hubAnalysis.id,
        fixtureId: hubAnalysis.fixtureId,
        analysisType: hubAnalysis.analysisType,
        version: hubAnalysis.version,
        summary: hubAnalysis.summary,
        createdAt: hubAnalysis.createdAt,
      })
      .from(hubAnalysis)
      .where(
        inArray(
          hubAnalysis.fixtureId,
          fixtures.map((f) => f.id),
        ),
      )
      .orderBy(desc(hubAnalysis.version), desc(hubAnalysis.createdAt));

    const escolhidas = new Map<number, Candidata>();
    for (const c of candidatas) {
      if (c.analysisType !== "Preview" && c.analysisType !== "Final") continue;
      escolhidas.set(c.fixtureId, preferirAnalise(escolhidas.get(c.fixtureId), c));
    }

    const analises: AnaliseSnap[] = [...escolhidas.values()].map((c) => ({
      id: c.id,
      fixtureId: c.fixtureId,
      summary: c.summary,
      createdAt: c.createdAt,
    }));
    if (!analises.length) return { dia: { ...vazio(data), fixtures }, erro: null };

    const ids = analises.map((a) => a.id);

    const [predicoes, valores] = await Promise.all([
      db
        .select({
          analysisId: hubPredictionRow.analysisId,
          market: hubPredictionRow.market,
          selection: hubPredictionRow.selection,
          probability: hubPredictionRow.probability,
        })
        .from(hubPredictionRow)
        .where(inArray(hubPredictionRow.analysisId, ids)),
      db
        .select({
          analysisId: hubValueBet.analysisId,
          market: hubValueBet.market,
          selection: hubValueBet.selection,
          probability: hubValueBet.probability,
          odds: hubValueBet.odds,
          value: hubValueBet.value,
        })
        .from(hubValueBet)
        .where(inArray(hubValueBet.analysisId, ids)),
    ]);

    return {
      dia: {
        data,
        fixtures,
        analises,
        predicoes: predicoes as PredicaoSnap[],
        valores: valores as ValorSnap[],
      },
      erro: null,
    };
  } catch (e) {
    return { dia: vazio(data), erro: String((e as Error)?.message || e).slice(0, 140) };
  }
}

/** Página de um mercado/uma data. */
export async function carregarMercado(
  janela: JanelaSeo,
  mercado: MercadoSeo,
  agora: Date = new Date(),
): Promise<MercadoDados & { erro: string | null }> {
  const { dia, erro } = await carregarDia(janela, agora);
  return { ...montarMercado(dia, janela, mercado), erro };
}

/** Índice da janela: os 7 mercados com cobertura, em uma passada de banco. */
export async function carregarIndice(
  janela: JanelaSeo,
  agora: Date = new Date(),
): Promise<IndiceDados & { erro: string | null }> {
  const { dia, erro } = await carregarDia(janela, agora);
  return { ...montarIndice(dia, janela), erro };
}

/**
 * Um `lastModified` real por mercado, para o sitemap.
 *
 * O sitemap precisa de TODAS as páginas publicadas (o `noindex` decide
 * indexação, não rastreamento — a mesma doutrina da rota de liga). Devolve a
 * data da análise mais recente de cada mercado; `null` quando não há análise,
 * e aí o sitemap usa a data do build.
 */
export async function atualizacoesPorMercado(
  janela: JanelaSeo,
  agora: Date = new Date(),
): Promise<Array<{ mercado: MercadoSeo; atualizadoEm: string | null }>> {
  const { dia } = await carregarDia(janela, agora);
  return montarIndice(dia, janela).itens.map((i) => ({
    mercado: i.mercado,
    atualizadoEm: i.atualizadoEm,
  }));
}
