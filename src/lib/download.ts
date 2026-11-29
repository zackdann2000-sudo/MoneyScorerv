/**
 * Download de arquivo nas rotas de exportação — uma decisão só, para todos.
 *
 * Módulo de SERVIDOR (usa `Response`), mas sem banco e sem rede: recebe as
 * linhas prontas e devolve a resposta com `Content-Disposition`.
 *
 * Duas regras que valem para todo export:
 *  1. o nome do arquivo termina com a data do recorte (`bankers-2026-11-29.csv`)
 *     para dois downloads não se sobrescreverem na pasta do usuário;
 *  2. `Content-Type` correto por formato — `.csv` com charset UTF-8 e `.xlsx`
 *     com o MIME OOXML. Navegador não adivinha, Excel não reclama.
 */
import { csvComBom, linhasParaCSV, nomeArquivoCSV, type CelulaCSV } from "./csv";
import { xlsxDeLinhas, XLSX_MIME } from "./xlsx";

export type FormatoExport = "csv" | "xlsx";

/** Lê `?formato=` com tolerância: qualquer coisa diferente de xlsx vira csv. */
export function formatoDe(valor: string | null | undefined): FormatoExport {
  return String(valor || "").toLowerCase() === "xlsx" ? "xlsx" : "csv";
}

/** `bankers-2026-11-29.csv` → `bankers-2026-11-29.xlsx`. */
export function comExtensao(nome: string, formato: FormatoExport): string {
  return formato === "xlsx" ? nome.replace(/\.csv$/i, ".xlsx") : nome;
}

export type OpcoesArquivo = {
  /** Base do nome, sem acento e sem extensão ("bankers", "track-record-picks"). */
  base: string;
  formato: FormatoExport;
  /** Nome da aba no Excel. */
  aba?: string;
};

/** Resposta de download pronta (CSV com BOM ou XLSX real). */
export function respostaArquivo(cabecalho: CelulaCSV[], linhas: CelulaCSV[][], opcoes: OpcoesArquivo): Response {
  const nome = comExtensao(nomeArquivoCSV(opcoes.base), opcoes.formato);

  if (opcoes.formato === "xlsx") {
    const bytes = xlsxDeLinhas(cabecalho, linhas, { aba: opcoes.aba ?? opcoes.base });
    /* `Uint8Array` é BodyInit válido em runtime; o tipo do DOM pede o genérico
       `ArrayBuffer` (e não `ArrayBufferLike`), então a conversão é só de tipo. */
    return new Response(bytes as unknown as BodyInit, {
      headers: {
        "Content-Type": XLSX_MIME,
        "Content-Disposition": `attachment; filename="${nome}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const csv = csvComBom(linhasParaCSV(cabecalho, linhas));
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nome}"`,
      "Cache-Control": "no-store",
    },
  });
}
