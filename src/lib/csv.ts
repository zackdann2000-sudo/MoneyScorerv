/**
 * Utilitário CSV puro (RFC 4180) — sem DOM, sem rede.
 *
 * Regras:
 *  • uma célula só é escapada quando contém `,`, aspas ou quebra de linha;
 *  • aspas internas viram `""`;
 *  • `null`/`undefined` viram string vazia (nunca "null"/"undefined" na planilha);
 *  • linha finalizada com `\r\n` (Excel/Windows-friendly);
 *  • `csvComBom` prefixa o BOM UTF-8 para o Excel abrir acentos em pt-BR.
 *
 * A montagem dos dados fica na tela; aqui só existe formatação testável.
 */

export type CelulaCSV = string | number | null | undefined;

/** Escapa uma célula conforme a RFC 4180. */
export function celulaCSV(valor: CelulaCSV): string {
  if (valor == null) return "";
  const s = String(valor);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Monta o texto CSV a partir do cabeçalho + linhas. */
export function linhasParaCSV(cabecalho: CelulaCSV[], linhas: CelulaCSV[][]): string {
  return [cabecalho, ...linhas]
    .map((linha) => linha.map(celulaCSV).join(","))
    .join("\r\n");
}

/** Prefixa o BOM UTF-8 (U+FEFF) para o Excel renderizar acentos corretamente. */
export function csvComBom(csv: string): string {
  return `\uFEFF${csv}`;
}

/**
 * Nome de arquivo com data local (YYYY-MM-DD) e base sem acento/espaço.
 * Ex.: `nomeArquivoCSV("Oportunidades do dia")` → `oportunidades-do-dia-2026-11-29.csv`.
 */
export function nomeArquivoCSV(base: string, d: Date = new Date()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const slug = base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return `${slug || "dados"}-${yyyy}-${mm}-${dd}.csv`;
}
