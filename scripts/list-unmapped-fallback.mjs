#!/usr/bin/env node
/**
 * Lista os times do arquivo Boleiros que AINDA NÃO têm clube identificado em
 * `fallback_team_map`, com o elenco de cada um.
 *
 * Serve para descobrir de que clube é cada slot (`pt_7`, `br_23`…) olhando os
 * jogadores — o JSON não traz nome de time, então a identificação é humana.
 *
 *   npm run fallback:list-unmapped                      # resumo por país
 *   npm run fallback:list-unmapped -- --pais pt         # elencos de Portugal
 *   npm run fallback:list-unmapped -- --pais pt --limite 5
 *   npm run fallback:list-unmapped -- --pais br --divisao 2
 *   npm run fallback:list-unmapped -- --json
 *
 * Somente leitura: não grava nada.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";

const args = process.argv.slice(2);
const flag = (nome) => {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : true) : undefined;
};
const PAIS = flag("pais") && flag("pais") !== true ? String(flag("pais")).toLowerCase() : null;
const DIVISAO = flag("divisao") && flag("divisao") !== true ? Number(flag("divisao")) : null;
/* `--limite` e `--limit` valem o mesmo: o runbook está em pt-BR, o teclado em EN. */
const LIMITE_BRUTO = [flag("limite"), flag("limit")].find((v) => v && v !== true);
const LIMITE = LIMITE_BRUTO ? Number(LIMITE_BRUTO) : Infinity;
const JSON_OUT = !!flag("json");

const NOMES_PAIS = {
  br: "Brasil", pt: "Portugal", it: "Itália", es: "Espanha", en: "Inglaterra",
  fr: "França", de: "Alemanha", ar: "Argentina", cl: "Chile", uy: "Uruguai",
  co: "Colômbia", py: "Paraguai", ec: "Equador", bo: "Bolívia", pe: "Peru",
  ve: "Venezuela", nl: "Holanda", sc: "Escócia", be: "Bélgica", tr: "Turquia",
  mx: "México", us: "EUA", sa: "Arábia Saudita",
};
const ORDEM_POS = ["GOL", "ZAG", "MEI", "ATA"];
const ROTULO_POS = { GOL: "GOL", ZAG: "DEF", MEI: "MEI", ATA: "ATA" };

function divisaoDoIndice(i) {
  if (i < 20) return 1;
  if (i < 40) return 2;
  return 3;
}

const arquivo = resolve(process.cwd(), "boleiros_nomes_reais_v6.json");
const doc = JSON.parse(readFileSync(arquivo, "utf8"));
const elencos = doc.elencos || {};

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("❌ DATABASE_URL não definida");
  process.exit(2);
}
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

let falhou = false;
try {
  await client.connect();
  const mapa = await client.query(`select team_key, team_name, external_team_id from fallback_team_map`);
  const mapeados = new Map(mapa.rows.map((r) => [r.team_key, r]));

  /* Monta a lista de não mapeados, já filtrada. */
  const semMapa = [];
  for (const [code, elenco] of Object.entries(elencos)) {
    if (mapeados.has(code)) continue;
    const [, idx] = code.split("_");
    const pais = code.split("_")[0];
    const divisao = divisaoDoIndice(Number(idx));
    if (PAIS && pais !== PAIS) continue;
    if (DIVISAO && divisao !== DIVISAO) continue;
    semMapa.push({ code, pais, divisao, elenco });
  }

  /* ---------- resumo (sem filtro de país) ---------- */
  if (!PAIS) {
    const resumo = {};
    for (const [code] of Object.entries(elencos)) {
      const pais = code.split("_")[0];
      resumo[pais] = resumo[pais] || { total: 0, mapeados: 0, semMapa: [] };
      resumo[pais].total++;
      if (mapeados.has(code)) resumo[pais].mapeados++;
      else resumo[pais].semMapa.push(code);
    }

    if (JSON_OUT) {
      console.log(JSON.stringify({ mapeados: mapeados.size, resumo }, null, 2));
      await client.end();
      process.exit(0);
    }

    console.log(`\n=== fallback_team_map — cobertura ===`);
    console.log(`mapeados: ${mapeados.size} · sem mapa: ${Object.keys(elencos).length - mapeados.size}\n`);
    console.log("país  total  com mapa  sem mapa   códigos sem mapa");
    for (const [pais, r] of Object.entries(resumo).sort((a, b) => a[0].localeCompare(b[0]))) {
      const faltando = r.semMapa.slice(0, 8).join(" ") + (r.semMapa.length > 8 ? " …" : "");
      console.log(
        `${pais.padEnd(5)} ${String(r.total).padStart(5)} ${String(r.mapeados).padStart(9)} ${String(r.semMapa.length).padStart(9)}   ${faltando}`
      );
    }
    console.log(`\nDetalhar os elencos: npm run fallback:list-unmapped -- --pais <código>`);
    await client.end();
    process.exit(0);
  }

  /* ---------- elencos completos do país pedido ---------- */
  const lista = semMapa.slice(0, LIMITE === Infinity ? undefined : LIMITE);

  if (JSON_OUT) {
    console.log(
      JSON.stringify(
        lista.map((t) => ({
          team_key: t.code,
          country: t.pais,
          division: t.divisao,
          jogadores: Object.fromEntries(
            ORDEM_POS.filter((p) => t.elenco[p]).map((p) => [p, t.elenco[p]])
          ),
        })),
        null,
        2
      )
    );
    await client.end();
    process.exit(0);
  }

  console.log(`\n=== ${NOMES_PAIS[PAIS] || PAIS.toUpperCase()} — ${semMapa.length} time(s) sem mapa${DIVISAO ? ` · divisão ${DIVISAO}` : ""} ===`);
  if (!lista.length) console.log("(nada sem mapa com esse filtro)");
  for (const t of lista) {
    const total = Object.values(t.elenco).reduce((a, b) => a + b.length, 0);
    console.log(`\n${t.code}  ·  divisão ${t.divisao}  ·  ${total} jogadores`);
    for (const pos of ORDEM_POS) {
      const nomes = t.elenco[pos];
      if (!nomes?.length) continue;
      console.log(`  ${ROTULO_POS[pos]}: ${nomes.join(", ")}`);
    }
  }
  if (semMapa.length > lista.length) {
    console.log(`\n… mais ${semMapa.length - lista.length} time(s). Use --limite N para ver todos.`);
  }
  console.log(`\nIdentificou algum? Acrescente em data/fallback-team-map.json e rode npm run data:seed-teammap`);
  await client.end();
} catch (e) {
  falhou = true;
  console.error(`❌ ${e.message}`);
  await client.end().catch(() => {});
}
if (falhou) process.exit(1);
