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
 *   Saques de linha (laterais) e tiros de meta NÃO existem no histórico por
 *   time de nenhum dos cinco hoje: a Sportmonks os publica no jogo isolado
 *   (type 60), não no histórico que este módulo lê. As duas métricas ficam
 *   declaradas com `opcional: true` — quando nenhum lado tem número elas saem
 *   do painel em vez de virar duas linhas de "Indisponível" para sempre.
 *
 *   • ESPN: `foulsCommitted`, `offsides`, `totalShots`, `shotsOnTarget`,
 *     `wonCorners`, `saves` (quando a liga publica boxscore completo) e
 *     `totalTackles` (raro no futebol da ESPN — vem `null`, não 0).
 *   • API-Football (`/fixtures/statistics`): "Fouls", "Offsides", "Total Shots",
 *     "Shots on Goal", "Corner Kicks", "Goalkeeper Saves". NÃO tem desarmes.
 *   • Sportmonks (`type_id`): 78 desarmes, 56 faltas, 51 impedimentos (ver
 *     `hub/smStats.ts`). Não publica finalizações no plano de team statistics.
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

export type GrupoId = "ataque" | "defesa" | "disciplina";

export type MetricaId =
  | "finalizacoes"
  | "chutesNoGol"
  | "passes"
  | "escanteios"
  | "desarmes"
  | "defesas"
  | "lateraisDeLinha"
  | "tirosDeMeta"
  | "faltasCometidas"
  | "faltasSofridas"
  | "cartoesAmarelos"
  | "cartoesVermelhos"
  | "impedimentos";

/** Menor amostra que sustenta uma média. Abaixo disso, a métrica some. */
export const MIN_JOGOS_METRICA = 3;

/** Janela padrão: os últimos 10 jogos encerrados. */
export const JANELA_PADRAO = 10;

/** O que CADA fornecedor publica no histórico por time (ver auditoria acima). */
export const CAPACIDADES: Record<FonteId, readonly MetricaId[]> = {
  espn: [
    "finalizacoes",
    "chutesNoGol",
    "passes",
    "escanteios",
    "desarmes",
    "defesas",
    "faltasCometidas",
    "faltasSofridas",
    "cartoesAmarelos",
    "cartoesVermelhos",
    "impedimentos",
  ],
  "api-football": [
    "finalizacoes",
    "chutesNoGol",
    "passes",
    "escanteios",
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
    unidade: string;
  }
> = {
  finalizacoes: { label: "Finalizações", grupo: "ataque", melhor: "maior", unidade: "por jogo" },
  chutesNoGol: { label: "Chutes no gol", grupo: "ataque", melhor: "maior", unidade: "por jogo" },
  passes: { label: "Passes totais", grupo: "ataque", melhor: "maior", unidade: "por jogo" },
  escanteios: { label: "Escanteios", grupo: "ataque", melhor: "maior", unidade: "por jogo" },
  desarmes: { label: "Desarmes", grupo: "defesa", melhor: "maior", unidade: "por jogo" },
  defesas: { label: "Defesas de goleiro", grupo: "defesa", melhor: "maior", unidade: "por jogo" },
  lateraisDeLinha: {
    label: "Arremessos laterais",
    grupo: "defesa",
    melhor: "maior",
    opcional: true,
    unidade: "por jogo",
  },
  tirosDeMeta: {
    label: "Tiros de meta",
    grupo: "defesa",
    melhor: "maior",
    opcional: true,
    unidade: "por jogo",
  },
  faltasCometidas: { label: "Faltas cometidas", grupo: "disciplina", melhor: "menor", unidade: "por jogo" },
  faltasSofridas: {
    label: "Faltas sofridas",
    grupo: "disciplina",
    melhor: "maior",
    derivada: true,
    unidade: "por jogo",
  },
  cartoesAmarelos: { label: "Cartões amarelos", grupo: "disciplina", melhor: "menor", unidade: "por jogo" },
  cartoesVermelhos: { label: "Cartões vermelhos", grupo: "disciplina", melhor: "menor", unidade: "por jogo" },
  impedimentos: { label: "Impedimentos", grupo: "disciplina", melhor: "menor", unidade: "por jogo" },
};

/** Ordem de exibição dentro de cada grupo. */
export const ORDEM_GRUPOS: readonly GrupoId[] = ["ataque", "defesa", "disciplina"];

export const NOME_GRUPO: Record<GrupoId, string> = {
  ataque: "Ataque",
  defesa: "Defesa",
  disciplina: "Disciplina",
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
  finalizacoes: (g) => num(g.shots),
  chutesNoGol: (g) => num(g.sot),
  passes: (g) => num(g.passes),
  escanteios: (g) => num(g.corners),
  desarmes: (g) => num(g.tackles),
  defesas: (g) => num(g.saves),
  lateraisDeLinha: (g) => num(g.throwIns),
  tirosDeMeta: (g) => num(g.goalKicks),
  faltasCometidas: (g) => num(g.fouls),
  /* Faltas sofridas = faltas cometidas pelo adversário. Derivado, não inventado. */
  faltasSofridas: (g) => num(g.oppFouls),
  cartoesAmarelos: (g) => num(g.yellow),
  cartoesVermelhos: (g) => num(g.red),
  impedimentos: (g) => num(g.offsides),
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
          casa,
          fora,
          comparavel: casa != null && fora != null,
        };
      });
    return {
      id: grupo,
      label: NOME_GRUPO[grupo],
      metricas,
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
