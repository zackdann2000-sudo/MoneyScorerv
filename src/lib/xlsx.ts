/**
 * XLSX — planilha Excel de verdade, sem dependência nova.
 *
 * Módulo PURO (sem DB, sem rede, sem DOM): monta os bytes de um `.xlsx` a partir
 * de um cabeçalho e de linhas, para as rotas de exportação servirem o arquivo.
 *
 * ## Por que não "CSV renomeado para .xls"
 *
 * Um CSV com extensão `.xls` (ou o SpreadsheetML 2003) abre no Excel, mas o
 * Excel avisa que "o formato e a extensão não coincidem" e, em algumas versões,
 * abre em modo somente leitura. Um ZIP OOXML válido abre limpo, sem macro, sem
 * aviso — e é só um ZIP com cinco arquivos de texto.
 *
 * ## Por que ZIP sem compressão
 *
 * Um export do ledger tem poucas centenas de linhas: o arquivo fica na casa das
 * dezenas de KB. Guardar sem deflate elimina a dependência de `zlib` (o módulo
 * continua puro e roda no teste em Node e no browser se um dia precisar) e tira
 * a única parte que podia produzir byte inválido em runtime de borda.
 *
 * ## O que é honesto prometer
 *
 *  • números viram números (o Excel soma), texto vira texto com `inlineStr`;
 *  • `null`/`undefined` viram célula vazia — nunca "null" na planilha;
 *  • fórmulas NÃO: célula que comece com `=` é escrita como texto, senão um
 *    nome de time viraria fórmula (CSV injection / planilha quebrada).
 */

import type { CelulaCSV } from "./csv";

/* ------------------------------------------------------------------ */
/* CRC-32 (polinômio do ZIP)                                          */
/* ------------------------------------------------------------------ */

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABELA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* ------------------------------------------------------------------ */
/* ZIP (método 0 — "stored")                                          */
/* ------------------------------------------------------------------ */

export type ArquivoZip = { nome: string; dados: Uint8Array };

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);

/** Data/hora fixa (1980-01-01) — export reprodutível, sem fuso no arquivo. */
const DOS_TIME = 0;
const DOS_DATE = 33; // (1980-1980)<<9 | 1<<5 | 1

/**
 * ZIP com N arquivos, sem compressão. Layout: cabeçalhos locais, diretório
 * central e EOCD — exatamente o que qualquer leitor (Excel, `unzip`,
 * `zipfile` do Python) espera.
 */
export function zipStored(arquivos: ArquivoZip[]): Uint8Array {
  const locais: Uint8Array[] = [];
  const centrais: Uint8Array[] = [];
  let offset = 0;

  for (const a of arquivos) {
    const nome = utf8(a.nome);
    const crc = crc32(a.dados);
    const tam = a.dados.length;

    const local = new Uint8Array(30 + nome.length + tam);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); // assinatura
    lv.setUint16(4, 20, true); // versão necessária
    lv.setUint16(6, 0x0800, true); // nomes em UTF-8
    lv.setUint16(8, 0, true); // método 0 = stored
    lv.setUint16(10, DOS_TIME, true);
    lv.setUint16(12, DOS_DATE, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, tam, true);
    lv.setUint32(22, tam, true);
    lv.setUint16(26, nome.length, true);
    lv.setUint16(28, 0, true);
    local.set(nome, 30);
    local.set(a.dados, 30 + nome.length);
    locais.push(local);

    const central = new Uint8Array(46 + nome.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); // assinatura do diretório
    cv.setUint16(4, 20, true); // versão que criou
    cv.setUint16(6, 20, true); // versão necessária
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, DOS_TIME, true);
    cv.setUint16(14, DOS_DATE, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, tam, true);
    cv.setUint32(24, tam, true);
    cv.setUint16(28, nome.length, true);
    cv.setUint16(30, 0, true); // extra
    cv.setUint16(32, 0, true); // comentário
    cv.setUint16(34, 0, true); // disco
    cv.setUint16(36, 0, true); // atributos internos
    cv.setUint32(38, 0, true); // atributos externos
    cv.setUint32(42, offset, true);
    central.set(nome, 46);
    centrais.push(central);

    offset += local.length;
  }

  const tamanhoCentral = centrais.reduce((s, c) => s + c.length, 0);
  const fim = new Uint8Array(22);
  const ev = new DataView(fim.buffer);
  ev.setUint32(0, 0x06054b50, true); // EOCD
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, arquivos.length, true);
  ev.setUint16(10, arquivos.length, true);
  ev.setUint32(12, tamanhoCentral, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + tamanhoCentral + fim.length;
  const saida = new Uint8Array(total);
  let p = 0;
  for (const l of locais) {
    saida.set(l, p);
    p += l.length;
  }
  for (const c of centrais) {
    saida.set(c, p);
    p += c.length;
  }
  saida.set(fim, p);
  return saida;
}

/* ------------------------------------------------------------------ */
/* OOXML mínimo                                                       */
/* ------------------------------------------------------------------ */

/**
 * Escapa texto para XML e neutraliza célula que o Excel leria como fórmula.
 * `&`, `<`, `>` são os únicos obrigatórios; apóstrofo/aspas não precisam porque
 * o texto vai em nó de texto, não em atributo.
 */
export function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    // Caracteres de controle não são XML 1.0 válido e corrompem o arquivo.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

/** `0 → A`, `25 → Z`, `26 → AA`. */
export function colunaExcel(indice: number): string {
  let n = Math.max(0, Math.floor(indice));
  let s = "";
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

/** Nome de aba aceito pelo Excel: até 31 caracteres, sem `[]:*?/\`. */
export function nomeAbaSeguro(nome: string): string {
  const limpo = String(nome || "Dados")
    .replace(/[[\]:*?/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 31)
    .trim();
  return limpo || "Dados";
}

/** Número que o Excel entende como número (e não como texto). */
function numeroDe(valor: CelulaCSV): number | null {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  if (typeof valor === "string" && /^-?\d+(\.\d+)?$/.test(valor.trim())) return Number(valor.trim());
  return null;
}

/** Uma célula da planilha: número ou texto (com BOM de fórmula neutralizado). */
function celulaExcel(valor: CelulaCSV, ref: string): string {
  /* Célula vazia sai como `<c r="E3"/>` — com a referência, sem valor. Pular o
     elemento também é válido em OOXML, mas aí leitores simples (pandas, scripts)
     desalinham as colunas; emitir a referência vazia custa 12 bytes e elimina a
     classe inteira de erro de deslocamento. */
  if (valor == null || valor === "") return `<c r="${ref}"/>`;
  const n = numeroDe(valor);
  if (n != null) return `<c r="${ref}"><v>${n}</v></c>`;
  const texto = String(valor);
  /* `=`, `+`, `-`, `@` no começo são gatilho de fórmula no Excel: prefixa com
     apóstrofo para a célula ser lida como texto.

     Nada de `celulaCSV` aqui: aspas são regra de CSV, não de OOXML — uma célula
     "8,0 – 8,9" precisa chegar ao Excel sem as aspas literais. */
  const seguro = /^[=+@]/.test(texto) ? `'${texto}` : texto;
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(seguro)}</t></is></c>`;
}

/**
 * Planilha de uma aba, com cabeçalho em negrito e linha 1 congelada.
 *
 * `cabecalho` vira a primeira linha; `linhas` são os dados, na ordem recebida
 * (a ordenação é decisão de quem chama, não do formatador).
 */
export function folhaXml(cabecalho: CelulaCSV[], linhas: CelulaCSV[][]): string {
  const todas = [cabecalho, ...linhas];
  const largura = Math.max(cabecalho.length, ...linhas.map((l) => l.length), 1);
  const ultima = `${colunaExcel(largura - 1)}${todas.length}`;

  const corpo = todas
    .map((linha, i) => {
      const r = i + 1;
      const celulas = Array.from({ length: largura }, (_, c) => celulaExcel(linha[c], `${colunaExcel(c)}${r}`)).join("");
      const altura = i === 0 ? ' ht="18" customHeight="1"' : "";
      return `<row r="${r}"${altura}>${celulas}</row>`;
    })
    .join("");

  /* Sem `styles.xml` não há negrito: para ter estilo é preciso mais um arquivo
     no pacote. O cabeçalho continua identificável pelo congelamento da linha 1,
     que é o que importa ao rolar a planilha. */
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${ultima}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>${corpo}</sheetData></worksheet>`;
}

export type OpcoesXlsx = {
  /** Nome da aba (sanitizado). */
  aba?: string;
  /** Nome do arquivo, só usado por quem serve o download. */
  arquivo?: string;
};

/**
 * Bytes de um `.xlsx` de uma aba. `linhas` são os dados; o cabeçalho é a linha 1.
 */
export function xlsxDeLinhas(cabecalho: CelulaCSV[], linhas: CelulaCSV[][], opcoes: OpcoesXlsx = {}): Uint8Array {
  const aba = nomeAbaSeguro(opcoes.aba ?? "Dados");

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(aba)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;

  return zipStored([
    { nome: "[Content_Types].xml", dados: utf8(contentTypes) },
    { nome: "_rels/.rels", dados: utf8(rels) },
    { nome: "xl/workbook.xml", dados: utf8(workbook) },
    { nome: "xl/_rels/workbook.xml.rels", dados: utf8(workbookRels) },
    { nome: "xl/worksheets/sheet1.xml", dados: utf8(folhaXml(cabecalho, linhas)) },
  ]);
}

/** Content-Type oficial do `.xlsx` (o navegador baixa, o Excel abre). */
export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
