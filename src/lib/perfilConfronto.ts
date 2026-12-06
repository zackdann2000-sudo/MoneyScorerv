/**
 * Raio-X Tático do confronto — médias dos últimos N jogos, por métrica e por time,
 * com CASCATA entre as 5 APIs do sistema.
 *
 * ============================ POR QUE ESTE ARQUIVO EXISTE ====================
 * O histórico por time chega de fornecedores diferentes e nenhum deles publica
 * TODAS as métricas. Este módulo guarda, em uma única tabela (`CAPACIDADES`), o
 * que cada API realmente entrega no histórico por time — e resolve cada métrica
 * na ordem de prioridade do sistema (ESPN → API-Football → Sportmonks →
 * Bzzoiro → Football-Data).
 *
 * Regra de ouro: métrica que nenhum fornecedor entregou vale `null` e vira
 * "Indisponível" na tela. Nunca zero — zero é um número, ausência não é.
 *
 * PURO: sem rede, sem banco, sem import de runtime. Recebe `HistGame[]` já
 * carregado (o cache `team_history_cache`) e devolve números.
 *
 * ------------------------------ AUDITORIA ---------------------------------
 * Fonte         │ Faltas │ F. sofridas │ Imped. │ Final. │ Chutes gol │ Esc. │ Passes │ Amarelos │ Vermelhos │ Desarmes │ Defesas │ Laterais │ T. meta
 * ──────────────┼────────┼─────────────┼────────┼────────┼────────────┼──────┼────────┼──────────┼───────────┼──────────┼─────────┼──────────┼────────
 * ESPN          │   ✅   │ ✅ derivado │   ✅   │   ✅   │     ✅     │  ✅  │ ⚠️ liga │    ✅    │    ✅     │ ⚠️ raro  │  ⚠️ raro │    ❌    │   ❌
 * API-Football  │   ✅   │ ✅ derivado │   ✅   │   ✅   │     ✅     │  ✅  │   ✅   │    ✅    │    ✅     │    ❌    │    ✅    │    ❌    │   ❌
 * Sportmonks    │   ✅   │ ✅ derivado │   ✅   │   ❌   │     ❌     │  ❌  │   ❌   │    ✅    │    ✅     │    ✅    │    ❌    │    ✅    │   ❌
 * Bzzoiro       │   ✅   │ ✅ derivado │   ✅   │   ✅   │     ✅     │  ✅  │   ❌   │    ✅    │    ✅     │    ❌    │    ✅    │    ❌    │   ❌
 * Football-Data │   ❌   │     ❌      │   ❌   │   ❌   │     ❌     │  ❌  │   ❌   │    ❌    │    ❌     │    ❌    │    ❌    │    ❌    │   ❌
 *
 *   Raio-X AVANÇADO (nível Flashscore) — o que a ESPN publica a mais no
 *   boxscore do jogo, confirmado no payload real:
 *
 *     blockedShots → finalizações bloqueadas · accuratePasses → passes certos
 *     passPct → precisão de passe (%) · totalLongBalls → passes longos
 *     totalCrosses → cruzamentos · interceptions → interceptações
 *     totalClearance → rebatidas · possessionPct → posse · totalPasses
 *
 *   MÉTRICAS QUE ENTRARAM COM O PARSER `statsAvancadas.ts` (Fatia 1): xG, xGOT,
 *   bolas na trave, passes no terço final e gols evitados passam a ser LIDOS
 *   quando a fonte publica o campo — a ESPN ainda NÃO publica nenhum deles nas
 *   ligas testadas (eng.1/esp.1/ita.1/usa.1, conferido na API), então na prática
 *   continuam vindo `null` e a tela escreve "Indisponível". O caminho está
 *   aberto: no dia em que a fonte mandar o número, ele aparece sem tocar em UI.
 *   xG só conta quando é o OFICIAL (API-Football `expected_goals`) ou o do
 *   próprio boxscore da ESPN; o `xgEst` do app é estimativa e não entra aqui.
 *
 *   Continuam sem fornecedor conhecido (`semFonte`): grandes chances, xGOT
 *   enfrentado, finalizações dentro/fora da área, duelos ganhos e erros que
 *   viraram finalização.
 *
 *   Saques de linha (laterais) e tiros de meta NÃO existem no histórico por
 *   time de nenhum dos cinco hoje: a Sportmonks os publica no jogo isolado,
 *   não no histórico que este módulo lê. As duas métricas ficam declaradas com
 *   `opcional: true` — quando nenhum lado tem número elas saem do painel em vez
 *   de virar duas linhas de "Indisponível" para sempre.
 *
 *   • ESPN: `foulsCommitted`, `offsides`, `totalShots`, `shotsOnTarget`,
 *     `wonCorners`, `saves` (quando a liga publica boxscore completo) e
 *     `totalTackles` (raro no futebol da ESPN — vem `null`, não 0).
 *   • API-Football (`/fixtures/statistics`): "Fouls", "Offsides", "Total Shots",
 *     "Shots on Goal", "Corner Kicks", "Goalkeeper Saves". NÃO tem desarmes.
 *   • Sportmonks (`statistics[].type.name`): desarmes, arremessos laterais,
 *     faltas e impedimentos — por NOME, nunca por `type_id`. Um probe na API
 *     real mostrou que os ids em circulação não conferem (hoje `52` é *Goals* e
 *     `84` é *Yellowcards*), então id numérico chutado está proibido aqui. Ver
 *     `hub/smStats.ts` e `statsAvancadas.ts`.
 *   • Bzzoiro (`/events/{id}/stats`): `fouls`, `offsides`, `total_shots`,
 *     `shots_on_target`, `corner_kicks`, `total_saves`. Sem desarmes.
 *   • Football-Data: só placar/tabela no plano free — nenhuma métrica de jogo.
 *
 *   "Faltas sofridas" não é invento: é a métrica `Fouls` do ADVERSÁRIO, que
 *   por definição é o que o time sofreu. Por isso é marcada como derivada
 *   (`derivada: true`) e a UI pode explicar a origem.
 * --------------------------------------------------------------------------
 */

import type { HistGame } from "./espn";

/* ============================= vocabulário ============================= */

export type FonteId = "espn" | "api-football" | "sportmonks" | "bzzoiro" | "footballdata";

/** Ordem da cascata — a mesma prioridade usada no resto do sistema. */
export const PRIORIDADE_FONTES: readonly FonteId[] = [
  "espn",
  "api-football",
  "sportmonks",
  "bzzoiro",
  "footballdata",
];

export const NOME_FONTE: Record<FonteId, string> = {
  espn: "ESPN",
  "api-football": "API-Football",
  sportmonks: "Sportmonks",
  bzzoiro: "Bzzoiro",
  footballdata: "Football-Data",
};

export type GrupoId = "ataque" | "posse" | "defesa" | "goleiro";

export type MetricaId =
  /* ---- ataque ---- */
  | "xg"
  | "xgOt"
  | "finalizacoes"
  | "chutesNoGol"
  | "finalizacoesBloqueadas"
  | "finalizacoesNaArea"
  | "finalizacoesForaArea"
  | "grandesChances"
  | "bolasNaTrave"
  | "escanteios"
  /* ---- posse e passes ---- */
  | "posse"
  | "passes"
  | "passesCertos"
  | "precisaoPasses"
  | "passesTercoFinal"
  | "passesLongos"
  | "cruzamentos"
  | "lateraisDeLinha"
  /* ---- defesa e disciplina ---- */
  | "desarmes"
  | "duelosGanhos"
  | "interceptacoes"
  | "rebatidas"
  | "errosQueViraramFinalizacao"
  | "faltasCometidas"
  | "faltasSofridas"
  | "impedimentos"
  | "cartoesAmarelos"
  | "cartoesVermelhos"
  /* ---- goleiro ---- */
  | "defesas"
  | "xgOtEnfrentado"
  | "golsEvitados"
  | "tirosDeMeta";

/** Menor amostra que sustenta uma média. Abaixo disso, a métrica some. */
export const MIN_JOGOS_METRICA = 3;

/** Janela padrão: os últimos 10 jogos encerrados. */
export const JANELA_PADRAO = 10;

/** O que CADA fornecedor publica no histórico por time (ver auditoria acima). */
export const CAPACIDADES: Record<FonteId, readonly MetricaId[]> = {
  espn: [
    "xg",
    "xgOt",
    "bolasNaTrave",
    "finalizacoes",
    "chutesNoGol",
    "finalizacoesBloqueadas",
    "escanteios",
    "posse",
    "passes",
    "passesCertos",
    "precisaoPasses",
    "passesTercoFinal",
    "passesLongos",
    "cruzamentos",
    "desarmes",
    "interceptacoes",
    "rebatidas",
    "faltasCometidas",
    "faltasSofridas",
    "cartoesAmarelos",
    "cartoesVermelhos",
    "impedimentos",
    "defesas",
    "golsEvitados",
  ],
  "api-football": [
    "xg",
    "finalizacoes",
    "chutesNoGol",
    "finalizacoesBloqueadas",
    "finalizacoesNaArea",
    "finalizacoesForaArea",
    "escanteios",
    "posse",
    "passes",
    "passesCertos",
    "defesas",
    "faltasCometidas",
    "faltasSofridas",
    "cartoesAmarelos",
    "cartoesVermelhos",
    "impedimentos",
  ],
  sportmonks: [
    "desarmes",
    "lateraisDeLinha",
    "faltasCometidas",
    "faltasSofridas",
    "cartoesAmarelos",
    "cartoesVermelhos",
    "impedimentos",
  ],
  bzzoiro: [
    "finalizacoes",
    "chutesNoGol",
    "escanteios",
    "defesas",
    "faltasCometidas",
    "faltasSofridas",
    "cartoesAmarelos",
    "cartoesVermelhos",
    "impedimentos",
  ],
  footballdata: [],
};

/** Definição de cada métrica: rótulo, grupo e para que lado o número é "bom". */
export const METRICAS: Record<
  MetricaId,
  {
    label: string;
    grupo: GrupoId;
    melhor: "maior" | "menor";
    derivada?: boolean;
    /** Métrica sem fornecedor conhecido: some do painel quando não há número. */
    opcional?: boolean;
    /** Nenhuma das 5 APIs publica ISTO no histórico: a UI mostra "Indisponível". */
    semFonte?: boolean;
    unidade: string;
    /** Sufixo do número na UI (ex.: "%" para posse e precisão de passe). */
    sufixo?: string;
  }
> = {
  /* ============================== ATAQUE ============================== */
  xg: {
    label: "xG (gols esperados)",
    grupo: "ataque",
    melhor: "maior",
    unidade: "por jogo",
  },
  xgOt: {
    label: "xGOT (xG no alvo)",
    grupo: "ataque",
    melhor: "maior",
    unidade: "por jogo",
  },
  finalizacoes: { label: "Finalizações", grupo: "ataque", melhor: "maior", unidade: "por jogo" },
  chutesNoGol: { label: "Finalizações no alvo", grupo: "ataque", melhor: "maior", unidade: "por jogo" },
  finalizacoesBloqueadas: {
    label: "Finalizações bloqueadas",
    grupo: "ataque",
    melhor: "menor",
    unidade: "por jogo",
  },
  finalizacoesNaArea: {
    label: "Finalizações na área",
    grupo: "ataque",
    melhor: "maior",
    unidade: "por jogo",
  },
  finalizacoesForaArea: {
    label: "Finalizações fora da área",
    grupo: "ataque",
    melhor: "maior",
    unidade: "por jogo",
  },
  grandesChances: {
    label: "Grandes chances",
    grupo: "ataque",
    melhor: "maior",
    semFonte: true,
    unidade: "por jogo",
  },
  bolasNaTrave: {
    label: "Bolas na trave",
    grupo: "ataque",
    melhor: "maior",
    unidade: "por jogo",
  },
  escanteios: { label: "Escanteios", grupo: "ataque", melhor: "maior", unidade: "por jogo" },

  /* ========================= POSSE E PASSES ========================= */
  posse: {
    label: "Posse de bola",
    grupo: "posse",
    melhor: "maior",
    unidade: "por jogo",
    sufixo: "%",
  },
  passes: { label: "Passes totais", grupo: "posse", melhor: "maior", unidade: "por jogo" },
  passesCertos: { label: "Passes certos", grupo: "posse", melhor: "maior", unidade: "por jogo" },
  precisaoPasses: {
    label: "Precisão de passe",
    grupo: "posse",
    melhor: "maior",
    unidade: "por jogo",
    sufixo: "%",
  },
  passesTercoFinal: {
    label: "Passes no terço final",
    grupo: "posse",
    melhor: "maior",
    unidade: "por jogo",
  },
  passesLongos: { label: "Passes longos", grupo: "posse", melhor: "maior", unidade: "por jogo" },
  cruzamentos: { label: "Cruzamentos", grupo: "posse", melhor: "maior", unidade: "por jogo" },
  lateraisDeLinha: {
    label: "Arremessos laterais",
    grupo: "posse",
    melhor: "maior",
    opcional: true,
    unidade: "por jogo",
  },

  /* ========================= DEFESA E DISCIPLINA ========================= */
  desarmes: { label: "Desarmes", grupo: "defesa", melhor: "maior", unidade: "por jogo" },
  duelosGanhos: {
    label: "Duelos ganhos",
    grupo: "defesa",
    melhor: "maior",
    semFonte: true,
    unidade: "por jogo",
  },
  interceptacoes: {
    label: "Interceptações",
    grupo: "defesa",
    melhor: "maior",
    unidade: "por jogo",
  },
  rebatidas: { label: "Rebatidas", grupo: "defesa", melhor: "maior", unidade: "por jogo" },
  errosQueViraramFinalizacao: {
    label: "Erros que viraram finalização",
    grupo: "defesa",
    melhor: "menor",
    semFonte: true,
    unidade: "por jogo",
  },
  faltasCometidas: { label: "Faltas cometidas", grupo: "defesa", melhor: "menor", unidade: "por jogo" },
  faltasSofridas: {
    label: "Faltas sofridas",
    grupo: "defesa",
    melhor: "maior",
    derivada: true,
    unidade: "por jogo",
  },
  impedimentos: { label: "Impedimentos", grupo: "defesa", melhor: "menor", unidade: "por jogo" },
  cartoesAmarelos: { label: "Cartões amarelos", grupo: "defesa", melhor: "menor", unidade: "por jogo" },
  cartoesVermelhos: { label: "Cartões vermelhos", grupo: "defesa", melhor: "menor", unidade: "por jogo" },

  /* ============================== GOLEIRO ============================== */
  defesas: { label: "Defesas do goleiro", grupo: "goleiro", melhor: "maior", unidade: "por jogo" },
  xgOtEnfrentado: {
    label: "xGOT enfrentado",
    grupo: "goleiro",
    melhor: "menor",
    semFonte: true,
    unidade: "por jogo",
  },
  golsEvitados: {
    label: "Gols evitados",
    grupo: "goleiro",
    melhor: "maior",
    unidade: "por jogo",
  },
  tirosDeMeta: {
    label: "Tiros de meta",
    grupo: "goleiro",
    melhor: "maior",
    opcional: true,
    unidade: "por jogo",
  },
};

/** Ordem de exibição dos grupos (o acordeão da UI segue esta ordem). */
export const ORDEM_GRUPOS: readonly GrupoId[] = ["ataque", "posse", "defesa", "goleiro"];

export const NOME_GRUPO: Record<GrupoId, string> = {
  ataque: "Ataque",
  posse: "Posse",
  defesa: "Defesa",
  goleiro: "Goleiro",
};

/* ============================= leitura do jogo ============================= */

/**
 * De onde sai o número de cada métrica dentro de um `HistGame`.
 *
 * É a MESMA leitura para todos os fornecedores de propósito: quem carregou o
 * histórico já normalizou o payload para `HistGame` (`espn.ts`, `smStats.ts`).
 * O que muda entre fornecedores é a CAPACIDADE (tabela acima), não a forma.
 */
const CAMPO: Record<MetricaId, (g: HistGame) => number | null> = {
  /* xG: só o OFICIAL (API-Football). O `xgEst` da ESPN é estimativa do app e
     não entra aqui — estimativa não vira "xG" na tela. */
  xg: (g) => num(g.xgF),
  xgOt: (g) => num(g.xgOtF),
  finalizacoes: (g) => num(g.shots),
  chutesNoGol: (g) => num(g.sot),
  finalizacoesBloqueadas: (g) => num(g.blockedShots),
  finalizacoesNaArea: (g) => num(g.shotsInsideBox),
  finalizacoesForaArea: (g) => num(g.shotsOutsideBox),
  grandesChances: (g) => num(g.bigChances),
  bolasNaTrave: (g) => num(g.hitWoodwork),
  escanteios: (g) => num(g.corners),
  posse: (g) => num(g.poss),
  passes: (g) => num(g.passes),
  passesCertos: (g) => num(g.accuratePasses),
  precisaoPasses: (g) => num(g.passPct),
  passesTercoFinal: (g) => num(g.finalThirdPasses),
  passesLongos: (g) => num(g.longBalls),
  cruzamentos: (g) => num(g.crosses),
  lateraisDeLinha: (g) => num(g.throwIns),
  desarmes: (g) => num(g.tackles),
  duelosGanhos: (g) => num(g.duelsWon),
  interceptacoes: (g) => num(g.interceptions),
  rebatidas: (g) => num(g.clearances),
  errosQueViraramFinalizacao: (g) => num(g.errorsToShot),
  faltasCometidas: (g) => num(g.fouls),
  /* Faltas sofridas = faltas cometidas pelo adversário. Derivado, não inventado. */
  faltasSofridas: (g) => num(g.oppFouls),
  impedimentos: (g) => num(g.offsides),
  cartoesAmarelos: (g) => num(g.yellow),
  cartoesVermelhos: (g) => num(g.red),
  defesas: (g) => num(g.saves),
  xgOtEnfrentado: (g) => num(g.xgOtA),
  golsEvitados: (g) => num(g.goalsPrevented),
  tirosDeMeta: (g) => num(g.goalKicks),
};

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/* =============================== contratos =============================== */

/** Um conjunto de jogos já carregado, marcado com quem o entregou. */
export type ConjuntoHistorico = { fonte: FonteId; jogos: readonly HistGame[] };

/** Resultado da resolução de UMA métrica para UM time. */
export type ResolucaoMetrica = {
  /** Média por jogo, 1 casa decimal. */
  media: number;
  /** Quantos jogos tinham o dado (não quantos jogos existem). */
  amostra: number;
  /** Quem entregou o número — é isso que a UI mostra no rodapé. */
  fonte: FonteId;
  /** true quando o número vem de campo derivado (faltas sofridas). */
  derivada: boolean;
};

export type LadoMetrica = {
  id: MetricaId;
  label: string;
  melhor: "maior" | "menor";
  derivada: boolean;
  /** Sufixo do número na UI ("%" em posse e precisão de passe). */
  sufixo?: string;
  /** true quando NENHUMA das 5 APIs publica isto no histórico → "Indisponível". */
  semFonte: boolean;
  /** `null` = nenhum fornecedor entregou. A UI escreve "Indisponível". */
  casa: ResolucaoMetrica | null;
  fora: ResolucaoMetrica | null;
  /** true quando os DOIS lados têm número (só aí a barra comparativa faz sentido). */
  comparavel: boolean;
};

export type GrupoPerfil = {
  id: GrupoId;
  label: string;
  metricas: LadoMetrica[];
  /** Quantas métricas do grupo têm os dois lados (é o número do acordeão). */
  disponiveis: number;
  /** true quando NENHUMA métrica do grupo tem os dois lados. */
  indisponivel: boolean;
};

export type PerfilConfronto = {
  grupos: GrupoPerfil[];
  /** Janela usada (nº máximo de jogos por time). */
  janela: number;
  /** Maior amostra entre as métricas entregues — para o rodapé de procedência. */
  amostra: number;
  /** Fontes que efetivamente entraram em algum número, na ordem da cascata. */
  fontes: FonteId[];
};

/* ============================== motor puro ============================== */

/**
 * Resolve UMA métrica para UM time, percorrendo a cascata.
 *
 * Para cada fornecedor na ordem de prioridade:
 *   1. ele publica essa métrica? (`CAPACIDADES`)
 *   2. existe conjunto carregado dele? (senão, pula sem gastar nada)
 *   3. a amostra dos últimos `janela` jogos tem ≥ `MIN_JOGOS_METRICA` valores?
 *
 * Passou nos três → devolve a média e o nome de quem entregou.
 * Nenhum passou → `null` (a UI mostra "Indisponível", nunca 0).
 */
export function resolverMetrica(
  conjuntos: readonly ConjuntoHistorico[],
  metrica: MetricaId,
  janela: number = JANELA_PADRAO,
): ResolucaoMetrica | null {
  const ler = CAMPO[metrica];
  for (const fonte of PRIORIDADE_FONTES) {
    if (!CAPACIDADES[fonte].includes(metrica)) continue;
    const conjunto = conjuntos.find((c) => c.fonte === fonte);
    if (!conjunto || !conjunto.jogos.length) continue;

    const valores = conjunto.jogos
      .slice(0, Math.max(1, janela))
      .map((g) => ler(g))
      .filter((v): v is number => v != null);

    if (valores.length < MIN_JOGOS_METRICA) continue;

    const soma = valores.reduce((s, v) => s + v, 0);
    return {
      media: Math.round((soma / valores.length) * 10) / 10,
      amostra: valores.length,
      fonte,
      derivada: Boolean(METRICAS[metrica].derivada),
    };
  }
  return null;
}

/** Monta o painel completo (grupos + barras) para os dois lados do confronto. */
export function perfilDoConfronto(
  entrada: { casa: readonly ConjuntoHistorico[]; fora: readonly ConjuntoHistorico[] },
  janela: number = JANELA_PADRAO,
): PerfilConfronto {
  const grupos: GrupoPerfil[] = ORDEM_GRUPOS.map((grupo) => {
    const metricas: LadoMetrica[] = (Object.keys(METRICAS) as MetricaId[])
      .filter((id) => METRICAS[id].grupo === grupo)
      /* Métrica opcional sem NENHUM dos dois lados não vira linha: ausência de
         dado não é conteúdo. As demais continuam aparecendo como "Indisponível"
         porque a ausência delas é informação sobre a fonte. */
      .filter((id) => {
        if (!METRICAS[id].opcional) return true;
        return (
          resolverMetrica(entrada.casa, id, janela) != null ||
          resolverMetrica(entrada.fora, id, janela) != null
        );
      })
      .map((id) => {
        const casa = resolverMetrica(entrada.casa, id, janela);
        const fora = resolverMetrica(entrada.fora, id, janela);
        return {
          id,
          label: METRICAS[id].label,
          melhor: METRICAS[id].melhor,
          derivada: Boolean(METRICAS[id].derivada),
          sufixo: METRICAS[id].sufixo,
          semFonte: Boolean(METRICAS[id].semFonte),
          casa,
          fora,
          comparavel: casa != null && fora != null,
        };
      });
    return {
      id: grupo,
      label: NOME_GRUPO[grupo],
      metricas,
      disponiveis: metricas.filter((m) => m.comparavel).length,
      indisponivel: metricas.every((m) => !m.comparavel),
    };
  });

  const planas = grupos.flatMap((g) => g.metricas);
  const amostra = Math.max(
    0,
    ...planas.flatMap((m) => [m.casa?.amostra ?? 0, m.fora?.amostra ?? 0]),
  );
  const usadas = new Set<FonteId>();
  for (const m of planas) {
    if (m.casa) usadas.add(m.casa.fonte);
    if (m.fora) usadas.add(m.fora.fonte);
  }

  return {
    grupos,
    janela,
    amostra,
    fontes: PRIORIDADE_FONTES.filter((f) => usadas.has(f)),
  };
}

/* ===================== melhor aposta por time (Task 2) =====================
   O Raio-X acima mostra MÉDIA. O Matchup Engine mostra FREQUÊNCIA: quantos
   dos últimos jogos passaram uma linha. A conta (escada de linhas, piso de
   amostra de 5, nada de zero inventado) mora num módulo só —
   `danielTipsScore.ts` — e é reexportada aqui para quem já lê o perfil.
   Reexport, não cópia: duas implementações dariam dois números na mesma tela.
   ========================================================================= */
export {
  melhorApostaDoTime,
  MIN_JOGOS_MATCHUP,
  PISO_ACERTO,
  type MelhorApostaTime,
} from "./danielTipsScore";
