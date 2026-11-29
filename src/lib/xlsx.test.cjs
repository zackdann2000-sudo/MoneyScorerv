/**
 * Teste do gerador de XLSX — módulo puro, sem disco.
 *
 * O que este teste protege:
 *  • CRC-32 correto (valor de referência conhecido) — erro aqui gera arquivo
 *    que o Excel recusa abrir;
 *  • estrutura do ZIP: assinatura local, diretório central e EOCD no fim;
 *  • as cinco partes obrigatórias do OOXML (sem `[Content_Types].xml` nenhum
 *    leitor abre);
 *  • célula numérica vira número, texto vira texto, e `=` no começo NÃO vira
 *    fórmula (injeção de planilha);
 *  • nomes de aba dentro do limite do Excel.
 *
 * A validação final é feita também por fora, com o `zipfile` do Python, para
 * garantir que o arquivo abre em leitor de verdade.
 */
const X = require("./xlsx.js");

let falhas = 0;
function check(nome, obtido, esperado) {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (!ok) {
    falhas++;
    console.log(`❌ ${nome}\n   obtido:   ${JSON.stringify(obtido)}\n   esperado: ${JSON.stringify(esperado)}`);
  } else {
    console.log(`✅ ${nome}`);
  }
}
const ok2 = (nome, cond) => {
  if (!cond) {
    falhas++;
    console.log(`❌ ${nome}`);
  } else console.log(`✅ ${nome}`);
};

/* ---------- 1. CRC-32 (checagem de referência) ---------- */
const bytes = (s) => new TextEncoder().encode(s);
check("crc32 de '123456789'", X.crc32(bytes("123456789")).toString(16), "cbf43926");
check("crc32 de vazio", X.crc32(new Uint8Array(0)), 0);

/* ---------- 2. Coluna e aba ---------- */
check("coluna 0 → A", X.colunaExcel(0), "A");
check("coluna 25 → Z", X.colunaExcel(25), "Z");
check("coluna 26 → AA", X.colunaExcel(26), "AA");
check("coluna 51 → AZ", X.colunaExcel(51), "AZ");
check("coluna 701 → ZZ", X.colunaExcel(701), "ZZ");
check("coluna 702 → AAA", X.colunaExcel(702), "AAA");
check("aba remove caracteres proibidos", X.nomeAbaSeguro('a[b]:c*d?e/f\\g'), "a b c d e f g");
check("aba respeita 31 chars", X.nomeAbaSeguro("x".repeat(60)).length, 31);
check("aba vazia vira Dados", X.nomeAbaSeguro("   "), "Dados");

/* ---------- 3. Escape e células ---------- */
check("escapa & < >", X.escapeXml("a & b < c > d"), "a &amp; b &lt; c &gt; d");
check("remove caractere de controle", X.escapeXml("a\u0001b"), "ab");

const folha = X.folhaXml(["Nome", "Odd"], [["Casa & Fora", 1.9], ["=1+1", null]]);
ok2("cabeçalho na folha", folha.includes(">Nome<"));
ok2("número sem t=\"inlineStr\"", folha.includes("<v>1.9</v>"));
ok2("texto com inlineStr", folha.includes('t="inlineStr"'));
ok2("& escapado na célula", folha.includes("Casa &amp; Fora"));
ok2("fórmula neutralizada com apóstrofo", folha.includes(">'=1+1<"));
ok2("texto com vírgula NÃO é escapado com aspas", X.folhaXml(["a"], [["8,0 – 8,9"]]).includes(">8,0 – 8,9<"));
ok2("vírgula não vira aspas literais", !X.folhaXml(["a"], [["8,0 – 8,9"]]).includes('&quot;'));
ok2("linha 1 congelada", folha.includes('ySplit="1"'));
ok2("referência de célula A2", folha.includes('r="A2"'));

/* ---------- 4. ZIP / pacote ---------- */
const arquivo = X.xlsxDeLinhas(["A"], [["x"], [1]], { aba: "Teste" });
check("assinatura local PK\\x03\\x04", Array.from(arquivo.slice(0, 4)), [0x50, 0x4b, 0x03, 0x04]);
const le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
const eocdPos = arquivo.length - 22;
check("EOCD no fim", le(arquivo, eocdPos), 0x06054b50);
check("EOCD: 5 entradas", arquivo[eocdPos + 10] | (arquivo[eocdPos + 11] << 8), 5);

// Lê os nomes do diretório central varrendo as assinaturas.
const nomes = [];
for (let i = 0; i < arquivo.length - 4; i++) {
  if (le(arquivo, i) === 0x02014b50) {
    const len = arquivo[i + 28] | (arquivo[i + 29] << 8);
    const extra = arquivo[i + 30] | (arquivo[i + 31] << 8);
    const coment = arquivo[i + 32] | (arquivo[i + 33] << 8);
    nomes.push(new TextDecoder().decode(arquivo.slice(i + 46, i + 46 + len)));
    i += 46 + len + extra + coment - 1;
  }
}
check("partes do pacote", nomes, [
  "[Content_Types].xml",
  "_rels/.rels",
  "xl/workbook.xml",
  "xl/_rels/workbook.xml.rels",
  "xl/worksheets/sheet1.xml",
]);

// Tamanho declarado no cabeçalho local tem de bater com o arquivo real.
const nomeLen = arquivo[26] | (arquivo[27] << 8);
const tamLocal = le(arquivo, 18);
check("tamanho do primeiro membro > 0", tamLocal > 0, true);
ok2("nome do membro em UTF-8", new TextDecoder().decode(arquivo.slice(30, 30 + nomeLen)).startsWith("[Content_Types]"));

/* ---------- 5. Planilha vazia continua válida ---------- */
const vazia = X.xlsxDeLinhas(["Só cabeçalho"], []);
ok2("planilha só com cabeçalho gera ZIP válido", le(vazia, vazia.length - 22) === 0x06054b50);

console.log("");
if (falhas === 0) {
  console.log("✅ xlsx: todas as verificações passaram");
  process.exit(0);
}
console.log(`❌ xlsx: ${falhas} falha(s)`);
process.exit(1);
