#!/usr/bin/env node
/**
 * Aplica drizzle/0027_fallback_players.sql (base auxiliar de jogadores).
 *
 * Por que não `drizzle-kit migrate`/`push`: o bookkeeping
 * `__drizzle_migrations` está dessincronizado (15 registros para 22+
 * migrations — o schema nasceu por push), então `migrate` tentaria reaplicar
 * 0000_init e `push` mexeria no schema inteiro. Aqui o alvo é só a 0027.
 *
 * Idempotente: `create table if not exists`, `create index if not exists` e o
 * seed do mapa com `on conflict do nothing`. Rodar duas vezes seguidas não
 * altera nada e não dá erro.
 *
 *   npm run db:migrate-fallback
 *   npm run db:migrate-fallback -- --dry-run
 *
 * Aborta com rollback total se qualquer statement falhar.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import pg from "pg";

const MIGRATION = "drizzle/0027_fallback_players.sql";
const TABELAS = ["fallback_team_map", "fallback_players"];
const dryRun = process.argv.includes("--dry-run");

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("❌ DATABASE_URL não definida");
  process.exit(2);
}

/** Torna cada statement reexecutável. */
function idempotente(stmt) {
  return stmt
    .replace(/create table "/i, 'create table if not exists "')
    .replace(/create index "/i, 'create index if not exists "')
    .replace(/create unique index "/i, 'create unique index if not exists "');
}

const declaracoes = readFileSync(MIGRATION, "utf8")
  .split("--> statement-breakpoint")
  .map((s) => s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim())
  .filter(Boolean)
  .map((s) => s.replace(/;+$/, ""))
  .map(idempotente);

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

async function estado() {
  const r = await client.query(
    `select table_name from information_schema.tables
      where table_schema = 'public' and table_name = any($1)`,
    [TABELAS],
  );
  return r.rows.map((x) => x.table_name).sort();
}

let falhou = false;
try {
  await client.connect();
  const antes = await estado();
  console.log(`antes: ${antes.length ? antes.join(", ") : "(nenhuma das tabelas)"}`);

  if (dryRun) {
    console.log(`\n-- dry-run: ${declaracoes.length} statement(s)`);
    for (const d of declaracoes) console.log(`\n${d};`);
    await client.end();
    process.exit(0);
  }

  await client.query("begin");
  for (const [i, d] of declaracoes.entries()) {
    try {
      await client.query(d);
    } catch (e) {
      throw new Error(`statement ${i + 1} falhou: ${e.message}\n--- SQL ---\n${d}`);
    }
  }

  // Verificações dentro da transação: se algo não existir, nada é comitado.
  const depois = await estado();
  for (const t of TABELAS) if (!depois.includes(t)) throw new Error(`❌ ${t} não existe depois da migration`);

  const uq = await client.query(
    `select conname from pg_constraint where conname = 'fallback_players_natural_unique'`,
  );
  if (!uq.rowCount) throw new Error("❌ unique(team_key, position, name_norm) ausente — ON CONFLICT do import falharia");

  const mapa = await client.query(`select count(*)::int n from fallback_team_map`);
  await client.query("commit");

  console.log(`✅ depois: ${depois.join(", ")}`);
  console.log(`✅ unique(team_key, position, name_norm) presente`);
  console.log(`✅ fallback_team_map: ${mapa.rows[0].n} time(s) mapeado(s)`);
  await client.end();
} catch (e) {
  falhou = true;
  try {
    await client.query("rollback");
  } catch {
    /* conexão já caiu */
  }
  console.error(`❌ ${e.message}`);
  await client.end().catch(() => {});
}
if (falhou) process.exit(1);
