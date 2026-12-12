/**
 * TEXTOS DE TELA — jargão do motor traduzido para português de produto.
 *
 * Módulo puro, sem React e sem I/O. Nada aqui reescreve número, corta casa
 * decimal ou inventa dado: só troca o termo técnico por um que a pessoa que
 * abre o app entende sem legenda.
 *
 * Fonte do jargão: `lib/formaRecente.ts` e `lib/blocoAnalises.ts` (texto do
 * ajuste de H2H). O motor continua dizendo "travado"; a tela diz "equilibrado".
 */

const TROCAS: [RegExp, string][] = [
  /* "H2H travado" = confronto direto com poucos gols, que derruba o total
     esperado. Para o usuário, o que importa é a leitura: histórico equilibrado. */
  [/H2H travado/gi, "Histórico H2H equilibrado"],
  [/H2H aberto/gi, "Histórico H2H com gols"],
];

/** Aplica as trocas de jargão. Texto sem jargão volta idêntico. */
export function humanizar(texto: string): string {
  return TROCAS.reduce((acc, [de, para]) => acc.replace(de, para), texto);
}
