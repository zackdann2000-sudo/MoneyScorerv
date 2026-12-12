/**
 * FBREF — a fonte de dados avançados (Opta) por jogador.
 *
 * O site do FBref não tem API e barra scraping (Cloudflare). O que funciona, e
 * é o que este módulo usa, é o dataset público do Hugging Face
 * `3zden/fbref_football_player_performance_2024-2025`: 2.273 jogadores do top-5
 * europeu na temporada 2024-25, com as métricas do FBref já tabuladas.
 *
 *   data/fbref/PlayersFBREF.csv            ← baixado por curl (fonte bruta)
 *   scripts/fbref-dataset.mjs              ← converte para tuplas compactas
 *   src/lib/fbref/jogadores.ts             ← o que este módulo importa
 *
 * A tabela viaja no bundle como módulo TS (serverless não tem `fs` garantido) e
 * **não** é dado inventado: valor ausente na fonte é `null`, nunca 0.
 *
 * PURO: sem rede, sem banco, sem `next`.
 *
 * O pareamento com o nome que a API-Football/ESPN mandam é o ponto frágil, e é
 * tratado com desconfiança de propósito: nome completo idêntico → aceita;
 * sobrenome sozinho → só se for ÚNICO no dataset e (quando dá para comparar) da
 * mesma faixa de posição. Caso contrário devolve `null` — melhor nenhum selo do
 * que o selo do jogador errado.
 */

import { JOGADORES_FBREF } from "./fbref/jogadores";

/** Faixa de posição do FBref (GB = goleiro). */
export type GrupoPosicao = "GB" | "DF" | "MT" | "AT";

/** Métricas do FBref que o motor consome. */
export type MetricaFbref = "xg90" | "xag90" | "progPasses90";

export const ROTULO_METRICA: Record<MetricaFbref, string> = {
  xg90: "xG",
  xag90: "xAG",
  progPasses90: "passes progressivos",
};

/** Tupla do dataset: [nome, posição, xG/90, xAG/90, passes progressivos/90, 90s]. */
type Linha = readonly [string, GrupoPosicao, number | null, number | null, number | null, number];

const LINHAS = JOGADORES_FBREF as readonly Linha[];

/**
 * Amostra mínima (em 90 minutos) para o jogador entrar na régua de percentil.
 *
 * Sem esse corte, um reserva com 12 minutos e um xG alto apareceria como
 * "Top 1%" e o selo viraria ruído. Ele continua existindo no lookup — só não
 * distorce a régua dos outros.
 */
export const MIN_NOVENTAS_PERCENTIL = 5;

export type PerfilFbref = {
  nome: string;
  grupo: GrupoPosicao;
  xg90: number | null;
  xag90: number | null;
  progPasses90: number | null;
  noventas: number;
  /** Percentil 0..100 contra jogadores do MESMO grupo de posição. */
  percentis: Record<MetricaFbref, number | null>;
  /** Tamanho da coorte usada no percentil (para a tela poder declarar a base). */
  coorte: number;
};

/** "Óscar Mingueza" → "oscar mingueza". Sem acento, sem pontuação, sem caixa. */
export function normalizarNome(nome: string): string {
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.'’]/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Posição como a API-Football/ESPN mandam ("G", "D", "M", "F") → grupo FBref. */
export function grupoDaFonte(posicao: string): GrupoPosicao | null {
  const p = normalizarNome(posicao);
  if (!p) return null;
  if (p === "g" || p === "gk" || p === "goalkeeper" || p === "goleiro" || p === "keeper") return "GB";
  if (p === "d" || p === "df" || p === "defender" || p === "zagueiro" || p === "lateral") return "DF";
  if (p === "m" || p === "mt" || p === "midfielder" || p === "meia" || p === "meio") return "MT";
  if (p === "f" || p === "at" || p === "attacker" || p === "forward" || p === "atacante") return "AT";
  return null;
}

/* -------------------------------------------------------------------------- */
/* ÍNDICES (montados uma vez, no carregamento do módulo)                       */
/* -------------------------------------------------------------------------- */

const POR_NOME = new Map<string, Linha>();
const POR_SOBRENOME = new Map<string, Linha[]>();

for (const l of LINHAS) {
  const chave = normalizarNome(l[0]);
  if (!chave) continue;
  if (!POR_NOME.has(chave)) POR_NOME.set(chave, l);
  const partes = chave.split(" ");
  const sobrenome = partes[partes.length - 1];
  if (sobrenome) {
    const lista = POR_SOBRENOME.get(sobrenome) ?? [];
    lista.push(l);
    POR_SOBRENOME.set(sobrenome, lista);
  }
}

/** Valor da métrica numa linha do dataset. */
const valor = (l: Linha, metrica: MetricaFbref): number | null =>
  metrica === "xg90" ? l[2] : metrica === "xag90" ? l[3] : l[4];

/** Valor da métrica no perfil já montado. */
const valorDoPerfil = (p: PerfilFbref, metrica: MetricaFbref): number | null =>
  metrica === "xg90" ? p.xg90 : metrica === "xag90" ? p.xag90 : p.progPasses90;

/** Coortes por grupo de posição: valores ordenados de cada métrica. */
const COORTES: Record<GrupoPosicao, { tamanho: number; valores: Record<MetricaFbref, number[]> }> = {
  GB: { tamanho: 0, valores: { xg90: [], xag90: [], progPasses90: [] } },
  DF: { tamanho: 0, valores: { xg90: [], xag90: [], progPasses90: [] } },
  MT: { tamanho: 0, valores: { xg90: [], xag90: [], progPasses90: [] } },
  AT: { tamanho: 0, valores: { xg90: [], xag90: [], progPasses90: [] } },
};

for (const l of LINHAS) {
  if (!(l[5] >= MIN_NOVENTAS_PERCENTIL)) continue;
  const c = COORTES[l[1]];
  c.tamanho++;
  for (const m of ["xg90", "xag90", "progPasses90"] as const) {
    const v = valor(l, m);
    if (v != null) c.valores[m].push(v);
  }
}
for (const c of Object.values(COORTES)) {
  for (const m of ["xg90", "xag90", "progPasses90"] as const) c.valores[m].sort((a, b) => a - b);
}

/**
 * Percentil 0..100 de `v` na coorte do grupo — fração de jogadores ABAIXO dele.
 *
 * `null` quando não há coorte com dado (nunca 0 como "pior do mundo").
 */
export function percentilDe(grupo: GrupoPosicao, metrica: MetricaFbref, v: number | null): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  const arr = COORTES[grupo].valores[metrica];
  if (arr.length < 10) return null;
  let abaixo = 0;
  while (abaixo < arr.length && arr[abaixo] < v) abaixo++;
  return Math.round((abaixo / arr.length) * 100);
}

/** Perfil completo de uma linha do dataset. */
function perfil(l: Linha): PerfilFbref {
  return {
    nome: l[0],
    grupo: l[1],
    xg90: l[2],
    xag90: l[3],
    progPasses90: l[4],
    noventas: l[5],
    percentis: {
      xg90: percentilDe(l[1], "xg90", l[2]),
      xag90: percentilDe(l[1], "xag90", l[3]),
      progPasses90: percentilDe(l[1], "progPasses90", l[4]),
    },
    coorte: COORTES[l[1]].tamanho,
  };
}

/**
 * Perfil do jogador no FBref, ou `null`.
 *
 * Ordem: nome completo → sobrenome único (ou único na faixa de posição da
 * fonte). Ambiguidade e divergência de posição devolvem `null`: um selo de
 * percentil no jogador errado é pior do que nenhum selo.
 */
export function buscarPerfil(nome: string, posicaoFonte?: string | null): PerfilFbref | null {
  const chave = normalizarNome(nome);
  if (!chave) return null;
  const grupo = grupoDaFonte(String(posicaoFonte ?? ""));

  const exato = POR_NOME.get(chave);
  if (exato) {
    // Guarda de sanidade: goleiro no app não pode virar zagueiro no FBref.
    if (grupo && exato[1] !== grupo) {
      const primeiraParte = chave.split(" ");
      const candidato = POR_SOBRENOME.get(primeiraParte[primeiraParte.length - 1])?.find((l) => l[1] === grupo);
      return candidato ? perfil(candidato) : null;
    }
    return perfil(exato);
  }

  const partes = chave.split(" ");
  const sobrenome = partes[partes.length - 1];
  const lista = POR_SOBRENOME.get(sobrenome);
  if (!lista?.length) return null;

  let candidatos = grupo ? lista.filter((l) => l[1] === grupo) : lista;
  /* Filtro extra pelo primeiro nome quando a fonte manda nome completo:
     "Matheus Nunes" não deve casar com outro "Nunes" só pelo sobrenome. */
  const primeiro = partes[0];
  if (candidatos.length > 1 && primeiro.length >= 2) {
    const porPrimeiro = candidatos.filter((l) => normalizarNome(l[0]).startsWith(primeiro));
    if (porPrimeiro.length) candidatos = porPrimeiro;
  }
  if (candidatos.length !== 1) return null;
  return perfil(candidatos[0]);
}

/* -------------------------------------------------------------------------- */
/* SELO DE PERCENTIL NO CARD DE PROPS                                          */
/* -------------------------------------------------------------------------- */

/**
 * Métrica do FBref que corresponde a cada mercado de props.
 *
 * Só entra aqui o que é a MESMA coisa (ou o mais próximo honesto): gols → xG,
 * assistências → xAG. `passesCertos` usa passes progressivos, que **não** são a
 * mesma métrica — por isso o selo de lá diz "passes progressivos" no rótulo e
 * nunca substitui o λ sem os limites de `lib/criacao`.
 */
export const METRICA_DO_PROP: Record<string, MetricaFbref> = {
  gols: "xg90",
  assistencias: "xag90",
  passesCertos: "progPasses90",
};

export type SeloPercentil = {
  metrica: MetricaFbref;
  /** Rótulo humano da métrica ("xG", "xAG", "passes progressivos"). */
  rotulo: string;
  /** Valor por 90 minutos no FBref. */
  valor: number;
  /** 0..100 contra a coorte de posição. */
  percentil: number;
  /** "Top 10%" — pronto para a UI. */
  selo: string;
  /** Grupo de posição da coorte (DF/MT/AT/GB). */
  grupo: GrupoPosicao;
  /** Quantos jogadores formam a coorte. */
  coorte: number;
};

/** Piso de percentil para o selo aparecer no card (75 = Top 25%). */
export const PERCENTIL_MINIMO_SELO = 75;

/** Texto do selo a partir do percentil. */
export function textoDoPercentil(percentil: number): string | null {
  if (!Number.isFinite(percentil) || percentil < PERCENTIL_MINIMO_SELO) return null;
  if (percentil >= 99) return "Top 1%";
  if (percentil >= 95) return "Top 5%";
  if (percentil >= 90) return "Top 10%";
  return "Top 25%";
}

/**
 * Selo de percentil do jogador no mercado do prop — `null` quando não há
 * pareamento, métrica ou percentil suficiente. Nada é arredondado para cima
 * para "ficar bonito": abaixo do piso, nenhum selo.
 */
export function seloDoProp(nome: string, stat: string, posicaoFonte?: string | null): SeloPercentil | null {
  const metrica = METRICA_DO_PROP[stat];
  if (!metrica) return null;
  const p = buscarPerfil(nome, posicaoFonte);
  if (!p) return null;
  const v = valorDoPerfil(p, metrica);
  const percentil = p.percentis[metrica];
  if (v == null || percentil == null) return null;
  const selo = textoDoPercentil(percentil);
  if (!selo) return null;
  return {
    metrica,
    rotulo: ROTULO_METRICA[metrica],
    valor: +v.toFixed(2),
    percentil,
    selo,
    grupo: p.grupo,
    coorte: p.coorte,
  };
}

/** Tamanho do dataset carregado (para diagnóstico/health check). */
export const TOTAL_FBREF = LINHAS.length;
