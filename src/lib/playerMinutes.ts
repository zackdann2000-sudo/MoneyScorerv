/**
 * MINUTOS DO JOGADOR (API-Football) — casamento PURO entre os jogos do ESPN e
 * as fixtures da API-Football.
 *
 * Módulo PURO (sem rede, sem banco, sem import de runtime): recebe o payload
 * já coletado/cacheado pela camada de dados (`playerMinutesAF.ts`) e a lista de
 * jogos que a tela quer preencher, e devolve os minutos jogados por jogo.
 *
 * Regra de ouro (dados): quando não há casamento confiável — data fora da
 * janela de ±1 dia, jogador ausente da fixture, nome ambíguo — a posição volta
 * `null`. NUNCA chuta 90, nunca estima por média. A UI segue mostrando
 * "Indisponível".
 */

/** Um jogo do ESPN como a tela já tem (data ISO + adversário). */
export type JogoAlvo = {
  data?: string;
  adversario?: string;
};

/** Uma fixture da API-Football já normalizada. */
export type JogoMinutosApi = {
  /** `YYYY-MM-DD` da fixture (já em UTC). */
  data: string;
  /** id da fixture na API-Football (para depuração/`/fixtures/players`). */
  fixture?: number;
  /** nome normalizado do jogador → minutos jogados (> 0). */
  minutos: Record<string, number>;
};

/** Payload guardado em `player_props_cache` para o time. */
export type PayloadMinutos = {
  teamId: string;
  teamName: string;
  /** Temporada de onde vieram as fixtures (`null` = últimos jogos genéricos). */
  season: number | null;
  /** Janela PEDIDA na coleta (mesmo se a fonte devolveu menos). */
  janela: number;
  jogos: JogoMinutosApi[];
};

/** Tolerância de fuso entre o ESPN e a API-Football, em dias. */
export const TOLERANCIA_DIAS = 1;

const DIA_MS = 24 * 60 * 60 * 1000;

/** Nome comparável: sem acento, minúsculo, só `a-z0-9`. */
export function normalizarNome(valor: unknown): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** `YYYY-MM-DD` de uma data ISO (ou `null` se não der para ler). */
export function diaDe(iso: unknown): string | null {
  const s = String(iso ?? "").trim();
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString().slice(0, 10);
}

/** Diferença absoluta em dias entre dois `YYYY-MM-DD` (`null` se inválido). */
export function diferencaDias(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return null;
  return Math.abs(Math.round((ta - tb) / DIA_MS));
}

/**
 * Chave do jogador no dicionário de uma fixture.
 *
 * 1. match exato pelo nome normalizado;
 * 2. senão, algum nome que CONTENHA o outro, desde que seja longo o bastante
 *    (>= 5 letras) e ÚNICO — "Vinicius" sozinho não pode casar dois jogadores.
 */
export function chaveJogador(nome: unknown, disponiveis: readonly string[]): string | null {
  const alvo = normalizarNome(nome);
  if (!alvo) return null;
  if (disponiveis.includes(alvo)) return alvo;

  const candidatos = disponiveis.filter((k) => {
    const menor = k.length <= alvo.length ? k : alvo;
    if (menor.length < 5) return false;
    return k.includes(alvo) || alvo.includes(k);
  });
  return candidatos.length === 1 ? candidatos[0] : null;
}

/**
 * Minutos por jogo, alinhados com `jogos` (mesmo índice, mesma ordem).
 *
 * Cada jogo do ESPN é casado com a fixture cujo dia esteja a no máximo
 * `TOLERANCIA_DIAS`. Se o jogador não aparece na fixture (ou o nome é ambíguo)
 * o índice recebe `null` — a UI mantém "Indisponível".
 */
export function casarMinutos(
  jogos: readonly JogoAlvo[],
  payload: PayloadMinutos | null | undefined,
  jogadorNome: unknown,
): (number | null)[] {
  const vazio = jogos.map(() => null as number | null);
  if (!payload || !Array.isArray(payload.jogos) || !payload.jogos.length) return vazio;
  if (!normalizarNome(jogadorNome)) return vazio;

  const fixtures = payload.jogos
    .map((j) => ({ dia: diaDe(j?.data), j }))
    .filter((x): x is { dia: string; j: JogoMinutosApi } => x.dia != null);

  if (!fixtures.length) return vazio;

  return jogos.map((alvo) => {
    const dia = diaDe(alvo?.data);
    if (!dia) return null;

    let melhor: { minutos: number; dist: number } | null = null;
    for (const { dia: diaF, j } of fixtures) {
      const dist = diferencaDias(dia, diaF);
      if (dist == null || dist > TOLERANCIA_DIAS) continue;
      const chave = chaveJogador(jogadorNome, Object.keys(j?.minutos ?? {}));
      if (!chave) continue;
      const minutos = Number(j.minutos[chave]);
      if (!Number.isFinite(minutos) || minutos <= 0) continue;
      if (!melhor || dist < melhor.dist) melhor = { minutos, dist };
    }
    return melhor ? melhor.minutos : null;
  });
}
