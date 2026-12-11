#!/usr/bin/env node
/**
 * Aplica drizzle/0029_understat_cache.sql — tabela `understat_cache`.
 *
 * Por que existe (mesmo motivo das 0021/0022/0025/0026): o banco de produção foi
 * construído com `db:push` + SQL manual, então `drizzle.__drizzle_migrations`
 * não bate com o journal e `drizzle-kit migrate` tentaria reaplicar `0000_init`.
 * `drizzle-kit push` num banco vivo com centenas de MB é uma aposta que este
 * projeto não faz mais — por isso o caminho é SQL versionado + este aplicador.
 *
 *   npm run db:migrate-understat
 *   npm run db:migrate-understat -- --dry-run
 *
 * Aborta se qualquer statement falhar: rollback total, nada fica pela metade.
 * Sem esta migração o app NÃO quebra: o store cai no catch e a cascata de xG
 * simplesmente pula o Understat (o resto continua funcionando).
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import pg from "pg";

const MIGRATION = "drizzle/0029_understat_cache.sql";
const TABELA = "understat_cache";
const INDICE = "understat_cache_updated_idx";
const dryRun = process.argv.includes("--dry-run");

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("❌ DATABASE_URL não definida");
  process.exit(2);
}

/** CREATE TABLE / CREATE INDEX já vêm com IF NOT EXISTS no arquivo; reforça. */
function idempotente(stmt) {
  return stmt
    .replace(/create table (?!if not exists)/i, "create table if not exists ")
    .replace(/create index (?!if not exists)/i, "create index if not exists ");
}

const declaracoes = readFileSync(MIGRATION, "utf8")
  .split("--> statement-breakpoint")
  .map((s) =>
    s
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n")
      .trim()
  )
  .filter(Boolean)
  .map((s) => s.replace(/;+$/, ""))
  .map(idempotente);

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

async function estado() {
  const t = await client.query(
    `select 1 from information_schema.tables where table_schema='public' and table_name=$1`,
    [TABELA]
  );
  const i = await client.query(
    `select 1 from pg_indexes where schemaname='public' and indexname=$1`,
    [INDICE]
  );
  let linhas = null;
  if (t.rowCount) {
    const [r] = (await client.query(`select count(*)::int as n from ${TABELA}`)).rows;
    linhas = r?.n ?? 0;
  }
  return { tabela: t.rowCount > 0, indice: i.rowCount > 0, linhas };
}

async function main() {
  console.log(`▶ ${MIGRATION}${dryRun ? " (dry-run)" : ""}`);
  await client.connect();

  const antes = await estado();
  console.log(
    `  antes: tabela=${antes.tabela ? "sim" : "não"} índice=${antes.indice ? "sim" : "não"}` +
      (antes.linhas != null ? ` linhas=${antes.linhas}` : "")
  );

  if (dryRun) {
    console.log(`  ${declaracoes.length} statement(s) seriam aplicados:`);
    declaracoes.forEach((d, i) => console.log(`  ${i + 1}. ${d.split("\n")[0].slice(0, 90)}…`));
    await client.end();
    return;
  }

  try {
    await client.query("begin");
    for (const d of declaracoes) await client.query(d);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback").catch(() => {});
    console.error(`❌ falhou; rollback aplicado: ${e.message}`);
    await client.end();
    process.exit(1);
  }

  const depois = await estado();
  console.log(
    `  depois: tabela=${depois.tabela ? "sim" : "não"} índice=${depois.indice ? "sim" : "não"} linhas=${depois.linhas}`
  );
  if (!depois.tabela || !depois.indice) {
    console.error("❌ verificação falhou (tabela ou índice ausente)");
    process.exit(1);
  }
  console.log("✅ 0029 aplicada");
  await client.end();
}

main().catch((e) => {
  console.error("❌", e.message);
  process.exit(1);
});
