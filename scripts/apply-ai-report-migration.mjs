#!/usr/bin/env node
/**
 * Aplica drizzle/0030_ai_report.sql (auditoria da aba "IA Analista").
 *
 * Mesmo motivo dos outros `apply-*-migration.mjs`: o bookkeeping
 * `drizzle.__drizzle_migrations` está dessincronizado do journal, então
 * `drizzle-kit migrate` tentaria reaplicar 0000_init e `push` mexeria no schema
 * inteiro. Aqui o alvo é só a 0030, em UMA transação e idempotente.
 *
 *   npm run db:migrate-ai-report
 *   npm run db:migrate-ai-report -- --dry-run
 *
 * Sem a tabela, a geração do relatório não quebra: `salvarRelatorioAnalista`
 * engole o erro e devolve null (o texto continua indo para a tela). O que se
 * perde é só a trilha de auditoria.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import pg from "pg";

const MIGRATION = "drizzle/0030_ai_report.sql";
const dryRun = process.argv.includes("--dry-run");

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("❌ DATABASE_URL não definida");
  process.exit(2);
}

const declaracoes = readFileSync(MIGRATION, "utf8")
  .split("--> statement-breakpoint")
  .map((s) =>
    s
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n")
      .trim(),
  )
  .filter(Boolean)
  .map((s) => s.replace(/;+$/, ""));

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

async function existe() {
  const r = await client.query(
    "select 1 from information_schema.tables where table_schema = 'public' and table_name = 'hub_ai_report'",
  );
  return r.rowCount > 0;
}

try {
  await client.connect();

  if (await existe()) {
    console.log("✅ hub_ai_report já existe — nada a fazer.");
    await client.end();
    process.exit(0);
  }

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
  await client.query("commit");

  if (!(await existe())) throw new Error("❌ hub_ai_report não existe depois do commit");
  console.log("✅ hub_ai_report criada (com índice fixture_id + created_at)");
  await client.end();
} catch (e) {
  try {
    await client.query("rollback");
  } catch {
    /* conexão já caiu */
  }
  console.error(`❌ ${e.message}`);
  await client.end().catch(() => {});
  process.exit(1);
}
