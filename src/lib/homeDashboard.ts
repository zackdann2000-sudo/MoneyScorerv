/**
 * Top jogos do dia para a home de quem já tem sessão.
 *
 * A fonte é `hubGames()` — **só Postgres**, nenhuma chamada de rede no render.
 * As probabilidades e o valor vêm do motor de oportunidades já gravado
 * (`hub_prediction` / `hub_value_bet`, os mesmos registros que
 * `/api/opportunities` devolve), então a home abre rápido e não gasta cota.
 *
 * Módulo puro: recebe o resultado do hub e devolve as linhas da tabela. Nada
 * de `fetch`, banco ou `Date.now()` escondido — a data do jogo vem da linha.
 */
import type { HubGame, HubGamesResult } from "@/lib/hub/queries";

export type TopJogo = {
  id: number;
  /** ISO do apito inicial — a UI formata em horário de Brasília. */
  inicioIso: string;
  liga: string;
  pais: string | null;
  casa: string;
  fora: string;
  logoCasa: string | null;
  logoFora: string | null;
  aoVivo: boolean;
  encerrado: boolean;
  /** "2-1" quando a bola já rolou. */
  placar: string | null;
  /** Ex.: "1X2 · Casa", "Gols · Mais de 2.5". `null` = jogo sem análise ainda. */
  pick: string | null;
  /** 0..100 — probabilidade do modelo para o pick. */
  prob: number | null;
  /** Odd da casa; `null` quando ninguém cotou. */
  odd: number | null;
  /** EV em % (prob × odd − 1); `null` sem odd. */
  ev: number | null;
  /** De onde saiu o pick: value bet gravada ou o 1X2 do modelo. */
  origem: "valor" | "1x2" | null;
  /** Gols esperados do jogo (λ do modelo). */
  xg: number | null;
};

export type TopJogosResumo = {
  jogos: TopJogo[];
  /** Jogos não encerrados na janela. */
  total: number;
  /** Quantos têm value bet gravada (com odd e EV). */
  comValor: number;
  /** Quantos estão sem análise do modelo. */
  semAnalise: number;
  /** `true` quando o banco não tinha jogo e o hub devolveu demonstração. */
  demo: boolean;
  aviso: string | null;
};

const MERCADO: Record<string, string> = {
  "1X2": "1X2",
  BTTS: "Ambas",
  "Over/Under": "Gols",
  DoubleChance: "Dupla",
  Corners: "Escanteios",
  Cards: "Cartões",
  HT: "1º tempo",
  "HT/FT": "HT/FT",
};

const SELECAO: Record<string, string> = {
  Home: "Casa",
  Draw: "Empate",
  Away: "Fora",
  Yes: "Sim",
  No: "Não",
  HomeOrDraw: "Casa/Empate",
  AwayOrDraw: "Fora/Empate",
  HomeOrAway: "Casa/Fora",
};

/** "Over/Under" + "Over 2.5" → "Gols · Mais de 2.5". */
function rotuloPick(market: string, selection: string): string {
  const m = MERCADO[market] ?? market;
  const s = SELECAO[selection] ?? selection.replace(/^Over /, "Mais de ").replace(/^Under /, "Menos de ");
  return `${m} · ${s}`;
}

const pct = (v: number): number => Math.round(v * 1000) / 10;

function deJogo(g: HubGame): TopJogo {
  const prob1x2 = g.probabilities;
  const melhor1x2 = prob1x2
    ? (["home", "draw", "away"] as const)
        .map((k) => ({
          sel: k === "home" ? "Home" : k === "draw" ? "Draw" : "Away",
          prob: prob1x2[k],
        }))
        .reduce((a, b) => (b.prob > a.prob ? b : a))
    : null;

  const valor = g.value;
  /* Preferência: a value bet gravada (tem odd e EV reais). Sem ela, o 1X2 do
     modelo — que não tem preço, então fica sem odd e sem EV na tela. */
  const pick = valor
    ? rotuloPick(valor.market, valor.selection)
    : melhor1x2
      ? rotuloPick("1X2", melhor1x2.sel)
      : null;
  const prob = valor ? pct(valor.probability) : melhor1x2 ? pct(melhor1x2.prob) : null;
  const odd = valor ? valor.odds : null;
  const ev = valor ? pct(valor.value) : null;

  return {
    id: g.id,
    inicioIso: g.kickoff.toISOString(),
    liga: g.league.name,
    pais: g.league.country,
    casa: g.home.name,
    fora: g.away.name,
    logoCasa: g.home.logoUrl,
    logoFora: g.away.logoUrl,
    aoVivo: g.liveState === "in",
    encerrado: g.liveState === "post",
    placar: g.liveState === "pre" ? null : `${g.homeScore}-${g.awayScore}`,
    pick,
    prob,
    odd,
    ev,
    origem: valor ? "valor" : melhor1x2 ? "1x2" : null,
    xg: g.expectedGoals,
  };
}

/**
 * Ordena o dia: primeiro quem tem EV (do maior para o menor), depois quem só
 * tem probabilidade, depois por horário. Jogo encerrado nunca entra.
 */
export function montarTopJogos(dados: HubGamesResult | null | undefined, limite = 8): TopJogosResumo {
  if (!dados) {
    return { jogos: [], total: 0, comValor: 0, semAnalise: 0, demo: false, aviso: "Não foi possível ler os jogos agora." };
  }
  if (dados.demo) {
    return {
      jogos: [],
      total: 0,
      comValor: 0,
      semAnalise: 0,
      demo: true,
      aviso: dados.notice ?? "Nenhum jogo sincronizado no banco.",
    };
  }

  const todos = dados.groups.flatMap((g) => g.games).map(deJogo);
  const abertos = todos.filter((j) => !j.encerrado);

  const ordenados = [...abertos].sort((a, b) => {
    if (a.aoVivo !== b.aoVivo) return a.aoVivo ? -1 : 1;
    const ea = a.ev ?? -Infinity;
    const eb = b.ev ?? -Infinity;
    if (eb !== ea) return eb - ea;
    const pa = a.prob ?? -Infinity;
    const pb = b.prob ?? -Infinity;
    if (pb !== pa) return pb - pa;
    return a.inicioIso.localeCompare(b.inicioIso);
  });

  return {
    jogos: ordenados.slice(0, limite),
    total: abertos.length,
    comValor: abertos.filter((j) => j.origem === "valor").length,
    semAnalise: abertos.filter((j) => j.origem == null).length,
    demo: false,
    aviso: null,
  };
}
