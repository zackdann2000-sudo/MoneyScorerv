#!/usr/bin/env node
/**
 * FBref → módulo .ts para o app.
 *
 * Entrada : data/fbref/PlayersFBREF.csv  (dataset público do Hugging Face
 *           `3zden/fbref_football_player_performance_2024-2025`, 2.273 jogadores,
 *           métricas Opta do FBref: xG, xAG, passes progressivos, conduções…)
 * Saída   : src/lib/fbref/jogadores.ts
 *
 * Por que um módulo .ts e não ler o CSV em runtime: o app roda em serverless,
 * sem `fs` garantido no bundle, e o transpilador dos testes
 * (`scripts/unit-tests.sh`) compila arquivo por arquivo, sem empacotar — um
 * `.json` importado viraria `require` de um arquivo que não existe no destino.
 * Um `.ts` compila como qualquer outro módulo, é tipado e não precisa de rede
 * em produção.
 *
 * Cada linha vira a tupla [nome, posição, xG/90, xAG/90, passesProgressivos/90,
 * 90s]: 60 bytes em vez de 250, e ainda dá para ler no lugar.
 *
 * Uso: node scripts/fbref-dataset.mjs
 *      node scripts/fbref-dataset.mjs --csv <outro.csv> --out <outro.ts>
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const argv = process.argv.slice(2);
const opt = (nome, padrao) => {
  const i = argv.indexOf(`--${nome}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : padrao;
};

const CSV = resolve(opt("csv", "data/fbref/PlayersFBREF.csv"));
const OUT = resolve(opt("out", "src/lib/fbref/jogadores.ts"));

/** Parser CSV mínimo (RFC 4180): aspas, aspas duplas escapadas e quebra no campo. */
function parseCsv(texto) {
  const linhas = [];
  let campo = "", linha = [], dentro = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (dentro) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; } else dentro = false;
      } else campo += c;
      continue;
    }
    if (c === '"') { dentro = true; continue; }
    if (c === ",") { linha.push(campo); campo = ""; continue; }
    if (c === "\n") { linha.push(campo); linhas.push(linha); linha = []; campo = ""; continue; }
    if (c === "\r") continue;
    campo += c;
  }
  if (campo.length || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter((l) => l.some((v) => String(v).trim() !== ""));
}

/** "3,371" → 3371 · "0.77" → 0.77 · vazio/lixo → null (nunca 0 inventado). */
const num = (v) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/"/g, "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
};
const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);

/** Posição do FBref (DF/MT/AT/GB) — o código é o que o site publica. */
const GRUPOS = { DF: "DF", MT: "MT", AT: "AT", GB: "GB", GK: "GB" };
/**
 * Posição com mais de uma faixa ("MT,DF", "AT,MT") fica com a PRIMEIRA que
 * existe no mapa: é a posição principal do jogador no dataset. Antes estas
 * linhas eram descartadas e levavam junto ~15% dos jogadores.
 */
const grupo = (p) => {
  const tokens = String(p || "").replace(/"/g, "").toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  for (const t of tokens) if (GRUPOS[t]) return GRUPOS[t];
  return null;
};

const linhas = parseCsv(readFileSync(CSV, "utf8"));
const cab = linhas[0].map((h) => h.trim());
const col = (nome) => {
  const i = cab.indexOf(nome);
  if (i < 0) throw new Error(`coluna ausente no CSV: ${nome}`);
  return i;
};
const C = {
  nome: col("Player"),
  pos: col("Position"),
  noventas: col("90s Played"),
  xg90: col("xG Per 90"),
  xag90: col("xAG Per 90"),
  prog: col("Progressive Passes"),
};

const jogadores = [];
let descartados = 0;
for (const l of linhas.slice(1)) {
  const nome = String(l[C.nome] || "").replace(/"/g, "").trim();
  const pos = grupo(l[C.pos]);
  const noventas = num(l[C.noventas]);
  if (!nome || !pos || noventas == null || noventas <= 0) { descartados++; continue; }
  const prog = num(l[C.prog]);
  jogadores.push([
    nome,
    pos,
    r3(num(l[C.xg90])),
    r3(num(l[C.xag90])),
    r3(prog == null ? null : prog / noventas),
    Math.round(noventas * 10) / 10,
  ]);
}

const linhasJs = jogadores.map((j) => JSON.stringify(j)).join(",\n");

const cabecalho = `/**
 * GERADO por scripts/fbref-dataset.mjs — NÃO editar à mão.
 *
 * FBref/Opta, temporada 2024-25 (dataset público do Hugging Face). Cada linha é
 * [nome, posição, xG/90, xAG/90, passes progressivos/90, 90s jogados].
 * Fonte bruta: data/fbref/PlayersFBREF.csv
 */
export type LinhaFbref = readonly [
  nome: string,
  grupo: string,
  xg90: number | null,
  xag90: number | null,
  progPasses90: number | null,
  noventas: number,
];

export const JOGADORES_FBREF: readonly LinhaFbref[] = [
`;

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${cabecalho}${linhasJs},\n];\n`);

const porGrupo = jogadores.reduce((acc, j) => ((acc[j[1]] = (acc[j[1]] || 0) + 1), acc), {});
console.log(`✅ ${jogadores.length} jogadores → ${OUT}`);
console.log(`   por posição: ${JSON.stringify(porGrupo)} · descartados: ${descartados}`);
