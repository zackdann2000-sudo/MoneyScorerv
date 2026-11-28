#!/usr/bin/env node
/**
 * Auditoria do boleiros_nomes_reais_v6.json (Fase 1 do plano fallback_players).
 *
 * Somente leitura: não toca no banco nem no arquivo. Responde:
 *   • which team codes exist and which country/division they belong to;
 *   • how many players, verified (no `*`) vs unverified (`*`);
 *   • consistency of the payload (positions, roster size, duplicates).
 *
 *   node scripts/audit-boleiros.mjs
 *   node scripts/audit-boleiros.mjs --json   # saída legível por máquina
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const FILE = resolve(process.cwd(), "boleiros_nomes_reais_v6.json");
const asJson = process.argv.includes("--json");

/** Prefixo do código → país. Só o que o arquivo declara em `obs`. */
const PAIS = {
  br: "Brasil", pt: "Portugal", it: "Itália", es: "Espanha", en: "Inglaterra",
  fr: "França", de: "Alemanha", ar: "Argentina", cl: "Chile", uy: "Uruguai",
  co: "Colômbia", py: "Paraguai", ec: "Equador", bo: "Bolívia", pe: "Peru",
  ve: "Venezuela", nl: "Holanda", sc: "Escócia", be: "Bélgica", tr: "Turquia",
  mx: "México", us: "EUA", sa: "Arábia Saudita",
};

/** Faixas de índice → divisão. Inferência confirmada pelo campo `obs`. */
function divisaoDoIndice(i) {
  if (i < 20) return 1;
  if (i < 40) return 2;
  return 3;
}

const raw = readFileSync(FILE, "utf8");
const doc = JSON.parse(raw);
const elencos = doc.elencos || {};

const totalTimes = Object.keys(elencos).length;
let totalJogadores = 0;
let naoVerificados = 0;
let verificados = 0;
const porPosicao = {};
const porPais = {};
const porDivisao = {};
const tamanhos = {};
const nomesNorm = new Map();
const amostrasPosicao = {};
let maiorNome = "";
let nomesComEspacoExtra = 0;
let timesForaDoPadrao = [];

for (const [code, elenco] of Object.entries(elencos)) {
  const m = /^([a-z]{2})_(\d+)$/.exec(code);
  if (!m) { timesForaDoPadrao.push(code); continue; }
  const [, pais, idxStr] = m;
  const idx = Number(idxStr);
  const div = divisaoDoIndice(idx);
  const chaveDiv = `${pais}_d${div}`;
  porDivisao[chaveDiv] = (porDivisao[chaveDiv] || 0) + 1;

  let noTime = 0;
  for (const [pos, arr] of Object.entries(elenco)) {
    if (!Array.isArray(arr)) continue;
    porPosicao[pos] = (porPosicao[pos] || 0) + arr.length;
    for (const bruto of arr) {
      const nome = String(bruto ?? "");
      if (!nome.trim()) continue;
      noTime++;
      totalJogadores++;
      porPais[pais] = (porPais[pais] || 0) + 1;
      if (nome.includes("*")) naoVerificados++;
      else verificados++;
      if (/\s{2,}|^\s|\s$/.test(nome)) nomesComEspacoExtra++;
      if (nome.length > maiorNome.length && !nome.includes("*")) maiorNome = nome;
      const limpo = nome.replace(/\*/g, "").trim().toLowerCase();
      nomesNorm.set(limpo, (nomesNorm.get(limpo) || 0) + 1);
      if (!amostrasPosicao[pos]) amostrasPosicao[pos] = [];
      if (amostrasPosicao[pos].length < 3) amostrasPosicao[pos].push(nome);
    }
  }
  tamanhos[noTime] = (tamanhos[noTime] || 0) + 1;
}

const duplicados = [...nomesNorm.entries()]
  .filter(([, n]) => n > 1)
  .sort((a, b) => b[1] - a[1]);

const paises = Object.keys(porPais).sort((a, b) => porPais[b] - porPais[a]);
const out = {
  arquivo: { bytes: Buffer.byteLength(raw), versao: doc.versao, data: doc.data, autor: doc.autor },
  times: {
    total: totalTimes,
    foraDoPadrao: timesForaDoPadrao,
    porDivisao,
    porPais: Object.fromEntries(paises.map((p) => [p, porPais[p]])),
    elencoTamanhos: tamanhos,
  },
  jogadores: {
    total: totalJogadores,
    verificados,
    naoVerificados,
    pctNaoVerificados: Number(((naoVerificados / totalJogadores) * 100).toFixed(2)),
    mediaPorTime: Number((totalJogadores / totalTimes).toFixed(2)),
    porPosicao,
    nomesComEspacoExtra,
    nomesUnicos: nomesNorm.size,
    nomesRepetidosEntreTimes: duplicados.length,
    ocorrenciasRepetidas: duplicados.reduce((a, [, n]) => a + n, 0),
    nomeMaisLongo: maiorNome,
    amostras: amostrasPosicao,
  },
  duplicadosTop: duplicados.slice(0, 10).map(([nome, n]) => ({ nome, n })),
};

if (asJson) {
  console.log(JSON.stringify(out, null, 2));
} else {
  const Linha = "─".repeat(66);
  console.log(`\nARQUIVO  ${FILE}`);
  console.log(`         ${out.arquivo.bytes.toLocaleString("pt-BR")} bytes · versão ${out.arquivo.versao} · ${out.arquivo.data}`);
  console.log(`\n${Linha}\nTIMES (elencos)\n${Linha}`);
  console.log(`total de códigos: ${out.times.total}   fora do padrão cc_n: ${timesForaDoPadrao.length}`);
  console.log("times por divisão inferida:");
  for (const [k, v] of Object.entries(porDivisao).sort()) console.log(`  ${k.padEnd(8)} ${v} times`);
  console.log("países:", paises.map((p) => `${p}=${porPais[p]}`).join("  "));
  console.log(`\n${Linha}\nJOGADORES\n${Linha}`);
  console.log(`total:            ${totalJogadores}`);
  console.log(`sem * (verific.): ${verificados}`);
  console.log(`com * (n/verif.): ${naoVerificados}  (${out.jogadores.pctNaoVerificados}%)`);
  console.log(`média por time:   ${out.jogadores.mediaPorTime}`);
  console.log(`por posição:      ${JSON.stringify(porPosicao)}`);
  console.log(`tamanhos de elenco: ${JSON.stringify(tamanhos)}`);
  console.log(`nomes únicos:     ${nomesNorm.size}  · repetidos entre times: ${duplicados.length} (${out.jogadores.ocorrenciasRepetidas} ocorrências)`);
  console.log(`\n${Linha}\nAMOSTRAS POR POSIÇÃO\n${Linha}`);
  for (const [pos, arr] of Object.entries(amostrasPosicao)) console.log(`  ${pos}: ${arr.join(" | ")}`);
  console.log("");
}
