#!/usr/bin/env node
/**
 * Semeia/atualiza `fallback_team_map` a partir de `data/fallback-team-map.json`.
 *
 * O arquivo Boleiros não traz nome de time — só um slot (`br_0`). Este JSON é a
 * ÚNICA fonte do vínculo slot → clube, preenchida à mão conferindo os elencos.
 * Enquanto um time não estiver aqui, o plantel dele fica gravado mas não é
 * servido como escalação (melhor vazio do que o time errado).
 *
 * Idempotente: upsert por `team_key`. Atualiza nome/país/divisão e PRESERVA
 * `external_team_id` (o vínculo com a API é editado à parte, não é sobrescrito
 * por um reseed do mapa).
 *
 *   npm run data:seed-teammap
 *   npm run data:seed-teammap -- --dry-run
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";

const ARQUIVO = resolve(process.cwd(), "data/fallback-team-map.json");
const dryRun = process.argv.includes("--dry-run");
/** Remove do banco os slots que saíram do JSON (ex.: br_16, conflito do Fortaleza). */
const PRUNE = process.argv.includes("--prune");

const mapa = JSON.parse(readFileSync(ARQUIVO, "utf8"));
if (!Array.isArray(mapa) || !mapa.length) {
  console.error("❌ data/fallback-team-map.json vazio ou inválido");
  process.exit(1);
}

/* Validação antes de tocar no banco: chave no padrão, país de 2 letras,
   divisão 1..3, nome não vazio, e nenhuma chave repetida. */
const problemas = [];
const vistos = new Set();
for (const t of mapa) {
  if (!/^[a-z]{2}_\d+$/.test(String(t.team_key || ""))) problemas.push(`team_key inválido: ${JSON.stringify(t.team_key)}`);
  if (!String(t.team_name || "").trim()) problemas.push(`team_name vazio em ${t.team_key}`);
  if (!/^[a-z]{2}$/.test(String(t.country_code || ""))) problemas.push(`country_code inválido em ${t.team_key}`);
  if (![1, 2, 3].includes(Number(t.division))) problemas.push(`division inválida em ${t.team_key}`);
  if (!String(t.team_key).startsWith(String(t.country_code) + "_")) {
    problemas.push(`${t.team_key} não combina com o país ${t.country_code}`);
  }
  if (vistos.has(t.team_key)) problemas.push(`team_key duplicado no JSON: ${t.team_key}`);
  vistos.add(t.team_key);
}
if (problemas.length) {
  console.error(`❌ ${problemas.length} problema(s) no mapa — nada foi gravado:`);
  for (const p of problemas) console.error(`   • ${p}`);
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("❌ DATABASE_URL não definida");
  process.exit(2);
}
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

let falhou = false;
try {
  await client.connect();

  const antes = await client.query(`select team_key, team_name from fallback_team_map`);
  const atuais = new Map(antes.rows.map((r) => [r.team_key, r.team_name]));
  const novos = mapa.filter((t) => !atuais.has(t.team_key));
  const mudados = mapa.filter((t) => atuais.has(t.team_key) && atuais.get(t.team_key) !== t.team_name);
  const doArquivo = new Set(mapa.map((t) => t.team_key));
  const sobrando = antes.rows.filter((r) => !doArquivo.has(r.team_key));

  console.log(`\n=== seed fallback_team_map ===`);
  console.log(`arquivo: ${ARQUIVO} (${mapa.length} times)`);
  console.log(`no banco hoje: ${antes.rowCount}`);
  console.log(`novos: ${novos.length}${novos.length ? " → " + novos.map((t) => `${t.team_key}=${t.team_name}`).join(", ") : ""}`);
  console.log(`renomeados: ${mudados.length}${mudados.length ? " → " + mudados.map((t) => `${t.team_key}: ${atuais.get(t.team_key)} → ${t.team_name}`).join(", ") : ""}`);
  if (sobrando.length) {
    const alvo = sobrando.map((r) => `${r.team_key}=${r.team_name}`).join(", ");
    console.log(`fora do JSON: ${sobrando.length} → ${alvo}` + (PRUNE ? "  (serão REMOVIDOS)" : "  (ficam; use --prune)"));
  }

  if (dryRun) {
    console.log(`\nDRY-RUN: nada gravado.`);
    await client.end();
    process.exit(0);
  }

  const params = [];
  const valores = mapa.map((t, i) => {
    const b = i * 4;
    params.push(t.team_key, String(t.team_name).trim(), t.country_code, Number(t.division));
    return `($${b + 1},$${b + 2},$${b + 3},$${b + 4}::smallint,'manual:usuario')`;
  });

  await client.query("begin");
  const r = await client.query(
    `insert into fallback_team_map (team_key, team_name, country_code, division, source)
     values ${valores.join(",")}
     on conflict (team_key) do update
       set team_name = excluded.team_name,
           country_code = excluded.country_code,
           division = excluded.division,
           source = excluded.source,
           updated_at = now()
       -- external_team_id fica de fora de propósito: é vínculo com a API e não
       -- pode ser zerado por um reseed do mapa.
     returning (xmax = 0) as inserido`,
    params,
  );
  const inseridos = r.rows.filter((x) => x.inserido).length;

  /* REMOÇÃO: só com --prune explícito. O plantel do slot continua em
     `fallback_players` (histórico), mas sem mapa o time deixa de ser servido. */
  let removidos = 0;
  if (PRUNE && sobrando.length) {
    const del = await client.query(`delete from fallback_team_map where team_key = any($1::text[])`, [
      sobrando.map((x) => x.team_key),
    ]);
    removidos = del.rowCount ?? 0;
  }

  const depois = await client.query(
    `select country_code, division, count(*)::int n from fallback_team_map group by 1,2 order by 1,2`,
  );
  await client.query("commit");

  console.log(`\n✅ ${inseridos} inserido(s), ${(r.rowCount ?? 0) - inseridos} atualizado(s)`);
  if (PRUNE) console.log(`✅ ${removidos} removido(s) por --prune`);
  console.log(`✅ total mapeado: ${antes.rowCount + inseridos - removidos}`);
  console.log(`por país/divisão: ${depois.rows.map((x) => `${x.country_code}_d${x.division}=${x.n}`).join("  ")}`);
  await client.end();
} catch (e) {
  falhou = true;
  try {
    await client.query("rollback");
  } catch {
    /* conexão caiu */
  }
  console.error(`❌ ${e.message}`);
  await client.end().catch(() => {});
}
if (falhou) process.exit(1);
