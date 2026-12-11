#!/usr/bin/env node
/**
 * Probe do SportMonks (v3) sem subir o app.
 *
 * Lê SPORTMONKS_TOKEN do .env e nunca imprime o token.
 *
 *   node scripts/sm-probe.mjs                        # valida o token em /leagues
 *   node scripts/sm-probe.mjs leagues "leagues?per_page=1"
 *   node scripts/sm-probe.mjs fixture "fixtures/19453299?include=statistics"
 *   node scripts/sm-probe.mjs xg "<fixtureId>"        # tenta a rota de xG
 *   node scripts/sm-probe.mjs league <id>             # liga + temporada atual
 */

import { readFileSync } from "node:fs";

const BASE = "https://api.sportmonks.com/v3/football";

function lerToken() {
  if (process.env.SPORTMONKS_TOKEN) return process.env.SPORTMONKS_TOKEN;
  let raw = "";
  try {
    raw = readFileSync(new URL("../.env", import.meta.url), "utf8");
  } catch {
    return "";
  }
  for (const linha of raw.split("\n")) {
    if (!/^\s*SPORTMONKS_TOKEN\s*=/.test(linha)) continue;
    const i = linha.indexOf("=");
    const v = linha.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    if (v) return v;
  }
  return "";
}

const TOKEN = lerToken();
if (!TOKEN) {
  console.error("SPORTMONKS_TOKEN ausente no .env");
  process.exit(1);
}

async function pedir(path) {
  const sep = path.includes("?") ? "&" : "?";
  const url = `${BASE}/${path}${sep}api_token=${encodeURIComponent(TOKEN)}`;
  const r = await fetch(url);
  const texto = await r.text();
  let corpo = null;
  try {
    corpo = JSON.parse(texto);
  } catch {
    corpo = { raw: texto.slice(0, 500) };
  }
  return { url: url.replace(TOKEN, "***"), status: r.status, corpo };
}

function valor() {
  const args = process.argv.slice(2);
  if (!args.length) return { path: "leagues?per_page=1" };
  const [cmd, arg] = args;
  if (cmd === "leagues" || cmd === "fixture" || cmd === "raw") return { path: arg };
  if (cmd === "league") return { path: `leagues/${arg}?include=currentSeason` };
  if (cmd === "xg") return { path: `xg/fixtures/${arg}` };
  return { path: cmd };
}

const { path } = valor();
const { url, status, corpo } = await pedir(path);

console.log(`GET ${url}`);
console.log(`HTTP ${status}`);

if (corpo?.message) {
  console.log(`message: ${corpo.message}`);
}

const data = corpo?.data;
if (Array.isArray(data)) {
  console.log(`data: array[${data.length}]`);
  if (data[0]) console.log(JSON.stringify(data[0], null, 2).slice(0, 1500));
} else if (data && typeof data === "object") {
  console.log(`data: objeto | chaves: ${Object.keys(data).join(", ")}`);
  console.log(JSON.stringify(data, null, 2).slice(0, 1500));
} else {
  console.log(JSON.stringify(corpo, null, 2).slice(0, 800));
}

const include = corpo?.meta?.include;
if (include) console.log(`meta.include: ${include}`);

process.exit(status === 200 ? 0 : 2);
