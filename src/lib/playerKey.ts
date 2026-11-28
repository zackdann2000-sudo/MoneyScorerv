/**
 * Normalização de nome de jogador — fonte única.
 *
 * O mesmo nome chega de fontes diferentes com acento, caixa, hífen e o
 * asterisco de "não verificado" do arquivo Boleiros ("Paredão*"). Qualquer join
 * por nome (fallback × API, foto × estatística) tem que passar por aqui, senão
 * "Léo Ortiz" e "Leo Ortiz" viram dois jogadores.
 *
 * A regra é a mesma que já rodava em `api/matches/[id]/stats/route.ts`: só
 * `a-z` e espaço sobrevivem. Isso apaga de propósito o hífen ("Al-Ghamdi" →
 * "alghamdi"), o que é o comportamento desejado: a fonte escreve o mesmo nome
 * com e sem hífen.
 */

/** Espaços repetidos e das pontas viram um único espaço. */
function colapsar(s: string) {
  return s.replace(/\s+/g, " ").trim();
}

/**
 * Chave de casamento: sem acento, minúscula, só letras e espaço.
 * Nome vazio ou composto só de pontuação devolve "" — quem chama deve descartar.
 */
export function normName(s: string): string {
  return colapsar(
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z ]/g, "")
  );
}

/** Chave estável de jogador para colunas `*_key` (nome com hífens, como no banco). */
export function playerKey(s: string): string {
  return normName(s).replace(/\s+/g, "-");
}

/** `true` quando o nome termina em `*` — marcador de "não confirmado por fonte". */
export function isUnverified(s: string): boolean {
  return /\*\s*$/.test(String(s || ""));
}

/**
 * Nome de exibição: só tira o asterisco e normaliza espaços.
 * NUNCA remove acento nem hífen — o nome na tela é o nome do jogador.
 */
export function cleanPlayerName(s: string): string {
  return colapsar(String(s || "").replace(/\*/g, ""));
}
