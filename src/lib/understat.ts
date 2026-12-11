/**
 * xG do Understat — leitura do payload que o site embute no HTML.
 *
 * COMO O DADO CHEGA
 * O Understat não tem API. A página `/league/<Liga>/<Temporada>` traz, dentro de
 * um `<script>`, uma linha deste formato:
 *
 *   var teamsData = JSON.parse('\x7B\x22id\x22:...');
 *
 * O JSON está codificado byte a byte em `\xNN` (para não ser lido como HTML).
 * Decodificar é trocar cada `\xNN` pelo caractere correspondente e então
 * parsear. Nada mais: não há endpoint JSON, não há header especial.
 *
 * O QUE ESTE MÓDULO GARANTE
 *  1. O parse é PURO (`parseUnderstatHtml`, `resumirTime`) — roda em teste
 *     unitário sem rede, sem banco, sem `fetch`.
 *  2. A busca por time é EXATA após normalizar (minúsculas, sem acento,
 *     só [a-z0-9]). "Man City" não casa com "Manchester City" por acidente;
 *     nome desconhecido devolve `null` e a cascata cai para o próximo
 *     fornecedor, em vez de colar o xG de outro clube.
 *  3. Nenhum número é estimado aqui. Se a página não tiver `teamsData` (site
 *     fora do ar, layout novo, bloqueio), a função devolve `null`.
 */

/** Ligas do Understat e o slug que vai na URL. */
export const UNDERSTAT_LEAGUES = {
  EPL: "EPL",
  La_liga: "La_liga",
  Bundesliga: "Bundesliga",
  Serie_A: "Serie_A",
  Ligue_1: "Ligue_1",
  RFPL: "RFPL",
} as const;

export type UnderstatLeague = keyof typeof UNDERSTAT_LEAGUES;

const SLUGS = new Set<string>(Object.values(UNDERSTAT_LEAGUES));

/** Um time com o xG/xGA **médio por jogo** da temporada. */
export type UnderstatTeam = {
  /** Nome como o Understat escreve ("Manchester City"). */
  team: string;
  /** xG médio por jogo (a favor). */
  xgFor: number;
  /** xG médio por jogo (contra). */
  xgAgainst: number;
  /** Quantos jogos entraram na média. */
  jogos: number;
};

export type UnderstatTable = {
  liga: UnderstatLeague;
  /** Temporada como veio na URL (2025 = 2025/26 no Understat). */
  season: number;
  times: UnderstatTeam[];
  /** Jogadores da mesma página (`playersData`). Vazio se o bloco faltar. */
  jogadores: UnderstatPlayer[];
};

/** `norm` — MESMA normalização usada no resto do projeto (acento/caixa/pontuação). */
export const normUnderstat = (s: string): string =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

/** Slug aceito na URL? Blindagem contra `league` arbitrária virar path. */
export const isUnderstatLeague = (slug: string): slug is UnderstatLeague => SLUGS.has(String(slug));

/**
 * Decodifica a string `\xNN` do Understat.
 *
 * POR QUE EM BYTES E NÃO EM CARACTERE: `\xNN` são BYTES do UTF-8 original, não
 * code points. Decodificar cada byte com `String.fromCharCode` transforma
 * `\xc3\xa9` (o "é" em UTF-8) em "Ã©" — acento quebrado em todo nome de time
 * e de jogador ("Atlético" virava "AtlÃ©tico"). A decodificação certa monta o
 * buffer de bytes e deixa o UTF-8 interpretar: por isso o laço abaixo empilha
 * bytes e chama `TextDecoder`.
 *
 * Aceita também `\uNNNN` e `\'` porque o site muda o escape sem aviso; escape
 * desconhecido passa como está, em vez de estourar.
 */
export function decodificarUnderstat(bruto: string): string {
  const s = String(bruto ?? "");
  const bytes: number[] = [];
  /* TextEncoder para os trechos literais: garante que um caractere já UTF-8
     no meio da string também vire os bytes certos. */
  const enc = new TextEncoder();

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && s[i + 1] === "x" && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 2, i + 4))) {
      bytes.push(parseInt(s.slice(i + 2, i + 4), 16));
      i += 3;
      continue;
    }
    if (c === "\\" && s[i + 1] === "u" && /^[0-9A-Fa-f]{4}$/.test(s.slice(i + 2, i + 6))) {
      const cp = parseInt(s.slice(i + 2, i + 6), 16);
      for (const b of enc.encode(String.fromCodePoint(cp))) bytes.push(b);
      i += 5;
      continue;
    }
    if (c === "\\" && s[i + 1] === "'") {
      bytes.push(0x27);
      i += 1;
      continue;
    }
    for (const b of enc.encode(c)) bytes.push(b);
  }

  return new TextDecoder("utf-8", { fatal: false }).decode(new Uint8Array(bytes));
}

/**
 * Extrai o bloco `var <nome> = JSON.parse('...')` do HTML e devolve o JSON já
 * decodificado. `null` quando o bloco não existe (site fora do ar / layout novo).
 */
export function extrairBloco(html: string, nome: string): unknown | null {
  const re = new RegExp(`var\\s+${nome}\\s*=\\s*JSON\\.parse\\(\\s*'([\\s\\S]*?)'\\s*\\)`);
  const m = re.exec(String(html ?? ""));
  if (!m) return null;
  try {
    return JSON.parse(decodificarUnderstat(m[1]));
  } catch {
    return null;
  }
}

/** `history` de um time -> média de xG/xGA por jogo. `null` se não houver jogo válido. */
export function resumirTime(
  time: string,
  history: unknown
): UnderstatTeam | null {
  const jogos = Array.isArray(history) ? history : [];
  let somaFor = 0;
  let somaContra = 0;
  let n = 0;
  for (const j of jogos as Record<string, unknown>[]) {
    const xf = Number(j?.xG);
    const xa = Number(j?.xGA);
    if (!Number.isFinite(xf) || !Number.isFinite(xa)) continue;
    somaFor += xf;
    somaContra += xa;
    n++;
  }
  if (!n) return null;
  return {
    team: String(time ?? "").trim(),
    xgFor: +(somaFor / n).toFixed(3),
    xgAgainst: +(somaContra / n).toFixed(3),
    jogos: n,
  };
}

/**
 * `teamsData` cru -> tabela de times. Puro: é o que o teste unitário exercita.
 *
 * O objeto vem como `{ "<id>": { title, history: [...] }, ... }`, mas a ordem
 * das chaves não é garantida, então ordenamos por xG desc para o resultado ser
 * determinístico.
 */
export function parseTeamsData(bruto: unknown): UnderstatTeam[] {
  if (!bruto || typeof bruto !== "object") return [];
  const times: UnderstatTeam[] = [];
  for (const valor of Object.values(bruto as Record<string, any>)) {
    const r = resumirTime(valor?.title ?? valor?.name ?? "", valor?.history);
    if (r) times.push(r);
  }
  return times.sort((a, b) => b.xgFor - a.xgFor || a.team.localeCompare(b.team));
}

/** HTML completo -> tabela. Puro (o teste passa um HTML mínimo aqui). */
export function parseUnderstatHtml(html: string): UnderstatTeam[] {
  return parseTeamsData(extrairBloco(html, "teamsData"));
}

/* =======================================================================
   JOGADORES (`playersData`)
   -----------------------------------------------------------------------
   O mesmo HTML traz `var playersData = JSON.parse('...')`, um ARRAY de
   jogadores da temporada. Campos usados aqui: `player_name`, `team_title`,
   `games`, `xG`, `shots`.
   ======================================================================= */

/** Um jogador com o xG por jogo da temporada. */
export type UnderstatPlayer = {
  player: string;
  team: string;
  /** xG total na temporada (como publicado). */
  xgTotal: number;
  /** xG médio por jogo — é o número que o motor de props consome. */
  xgPorJogo: number;
  /** Jogos computados (o Understat conta entradas, não minutos). */
  jogos: number;
  chutes: number;
};

/**
 * `playersData` cru -> lista de jogadores. Puro.
 *
 * Só entra quem tem `games > 0` e xG numérico: dividir por zero jogos daria
 * `Infinity`, que viraria lambda absurdo no motor de props.
 */
export function parsePlayersData(bruto: unknown): UnderstatPlayer[] {
  if (!Array.isArray(bruto)) return [];
  const out: UnderstatPlayer[] = [];
  for (const p of bruto as Record<string, unknown>[]) {
    const jogos = Number(p?.games);
    const xg = Number(p?.xG);
    if (!Number.isFinite(jogos) || jogos <= 0) continue;
    if (!Number.isFinite(xg) || xg < 0) continue;
    const nome = String(p?.player_name ?? "").trim();
    if (!nome) continue;
    out.push({
      player: nome,
      team: String(p?.team_title ?? "").trim(),
      xgTotal: +xg.toFixed(3),
      xgPorJogo: +(xg / jogos).toFixed(4),
      jogos,
      chutes: Number.isFinite(Number(p?.shots)) ? Number(p.shots) : 0,
    });
  }
  return out.sort((a, b) => b.xgTotal - a.xgTotal || a.player.localeCompare(b.player));
}

/** HTML completo -> jogadores. Puro. */
export function parseUnderstatPlayersHtml(html: string): UnderstatPlayer[] {
  return parsePlayersData(extrairBloco(html, "playersData"));
}

/** Acha um time na tabela por nome normalizado. Exato: sem fuzzy. */
export function acharTime(times: UnderstatTeam[], nome: string): UnderstatTeam | null {
  const alvo = normUnderstat(nome);
  if (!alvo) return null;
  const achado = times.find((t) => normUnderstat(t.team) === alvo);
  return achado ?? null;
}

/* =======================================================================
   CIRCUIT BREAKER — "We will come back soon"
   -----------------------------------------------------------------------
   Quando o Understat entra em manutenção ele responde **HTTP 200** com uma
   página de erro sem `teamsData`. Sem esta trava, cada análise pagava os ~2s
   da requisição só para descobrir que não havia dado.

   Uma página de manutenção liga o breaker por 1h: as chamadas seguintes nem
   tocam a rede e a cascata cai direto na API-Football. O estado vive em
   memória aqui (barato, vale para o processo) e é PERSISTIDO no Neon por
   `understatStore` — cada lambda da Vercel tem a sua memória, então só o
   flag no banco faz o breaker valer entre instâncias.
   ======================================================================= */

/** Texto que a página de manutenção do Understat publica no `<body>`. */
export const MANUTENCAO_TEXTO = "We will come back soon";

/** Quanto tempo o breaker fica ligado depois de detectar a manutenção. */
export const MANUTENCAO_MS = 60 * 60 * 1000;

let bloqueadoAteMs = 0;

/** O HTML é a página de manutenção (sem dados), não uma página de liga? */
export function paginaEmManutencao(html: string): boolean {
  return String(html ?? "").includes(MANUTENCAO_TEXTO);
}

/** O breaker está ligado agora? (milissegundos, comparado com o agora) */
export function understatBloqueado(agora = Date.now()): boolean {
  return agora < bloqueadoAteMs;
}

/**
 * Liga o breaker até `ateMs` (padrão: agora + 1h).
 *
 * Nunca ENCURTA um bloqueio já ativo: se uma chamada em voo detectar a
 * manutenção depois de outra já ter ligado o breaker, o vencimento mais
 * distante vence.
 */
export function bloquearUnderstat(ateMs = Date.now() + MANUTENCAO_MS): void {
  if (Number.isFinite(ateMs) && ateMs > bloqueadoAteMs) bloqueadoAteMs = ateMs;
}

/** Desliga o breaker (usado por teste e por quem quer forçar nova tentativa). */
export function liberarUnderstat(): void {
  bloqueadoAteMs = 0;
}

/* =======================================================================
   REDE — separada do parse de propósito: o teste unitário não toca aqui.
   ======================================================================= */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const UNDERSTAT_BASE = "https://understat.com";

/**
 * Baixa a página da liga e devolve os times. `null` em qualquer falha —
 * quem chama decide o fallback (a cascata segue para API-Football).
 *
 * `fetchImpl` existe para o teste injetar um stub e para o chamador reaproveitar
 * o `fetch` instrumentado do projeto, se houver.
 */
export async function getUnderstatXG(
  league: string,
  season: number,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<UnderstatTable | null> {
  if (!isUnderstatLeague(league)) return null;
  const ano = Number(season);
  if (!Number.isInteger(ano) || ano < 2014 || ano > 2100) return null;

  /* Circuit breaker: manutenção detectada nos últimos 60 min → nem tenta. */
  if (understatBloqueado()) return null;

  const f = opts.fetchImpl ?? fetch;
  const url = `${UNDERSTAT_BASE}/league/${league}/${ano}`;

  try {
    const r = await f(url, {
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-GB,en;q=0.9",
        Referer: `${UNDERSTAT_BASE}/`,
      },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
    });
    if (!r.ok) return null;
    const html = await r.text();
    /* HTTP 200 + "We will come back soon" = manutenção. Liga o breaker e sai:
       as próximas chamadas (desta e de outras lambdas, via Neon) pulam o
       Understat e a cascata cai direto na API-Football. */
    if (paginaEmManutencao(html)) {
      bloquearUnderstat();
      return null;
    }
    const times = parseUnderstatHtml(html);
    if (!times.length) return null;
    /* `playersData` pode faltar numa página degradada; nesse caso os times
       ainda servem e a cascata de jogador simplesmente fica sem dado. */
    return { liga: league, season: ano, times, jogadores: parseUnderstatPlayersHtml(html) };
  } catch {
    return null;
  }
}
