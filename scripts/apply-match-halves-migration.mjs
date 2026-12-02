#!/usr/bin/env node
/**
 * Aplica drizzle/0028_match_halves.sql — tabela `match_halves_cache`.
 *
 * Por que existe (mesmo motivo das 0021/0022/0025/0026): o banco de produção foi
 * construído com `db:push` + SQL manual, então `drizzle.__drizzle_migrations`
 * não bate com o journal e `drizzle-kit migrate` tentaria reaplicar `0000_init`.
 *
 * O que entra:
 *   match_halves_cache              1 linha por jogo encerrado com 1º/2º tempo
 *   match_halves_espn_idx           join por id da ESPN (histórico do time)
 *   match_halves_bz_idx             auditoria/refetch por id da Bzzoiro
 *   match_halves_league_date_idx    filtro por liga + data
 *
 *   npm run db:migrate-match-halves
 *   npm run db:migrate-match-halves -- --dry-run
 *
 * Aborta se qualquer statement falhar: rollback total, nada fica pela metade.
 * Sem esta migração o app NÃO quebra: `halvesPorEspnIds` cai no catch e devolve
 * mapa vazio; os mercados de 1º tempo do Radar continuam "Indisponível".
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import pg from "pg";

const MIGRATION = "drizzle/0028_match_halves.sql";
const dryRun = process.argv.includes("--dry-run");

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("❌ DATABASE_URL não definida");
  process.exit(2);
}

const TABELA = "match_halves_cache";
const INDICES = ["match_halves_espn_idx", "match_halves_bz_idx", "match_halves_league_date_idx"];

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
      .trim(),
  )
  .filter(Boolean)
  .map((s) => s.replace(/;+$/, ""))
  .map(idempotente);

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

async function estado() {
  const t = await client.query(
    `select 1 from information_schema.tables where table_schema='public' and table_name=$1`,
    [TABELA],
  );
  const idx = [];
  for (const nome of INDICES) {
    const r = await client.query(
      `select 1 from pg_indexes where schemaname='public' and indexname=$1`,
      [nome],
    );
    idx.push({ nome, existe: r.rowCount > 0 });
  }
  const linhas = t.rowCount
    ? (await client.query(`select count(*)::int as n from "match_halves_cache"`)).rows[0]?.n ?? 0
    : 0;
  return { tabela: t.rowCount > 0, indices: idx, linhas };
}

async function main() {
  console.log(`▶ ${MIGRATION}${dryRun ? " (dry-run)" : ""}`);
  await client.connect();

  const antes = await estado();
  console.log(
    `  antes: tabela=${antes.tabela ? "sim" : "não"} índices=${antes.indices.filter((i) => i.existe).length}/${INDICES.length} linhas=${antes.linhas}`,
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
    `  depois: tabela=${depois.tabela ? "sim" : "não"} índices=${depois.indices.filter((i) => i.existe).length}/${INDICES.length} linhas=${depois.linhas}`,
  );
  if (!depois.tabela || depois.indices.some((i) => !i.existe)) {
    console.error("❌ verificação falhou (tabela ou índice ausente)");
    process.exit(1);
  }
  console.log("✅ 0028 aplicada");
  await client.end();
}

main().catch((e) => {
  console.error("❌", e.message);
  process.exit(1);
});
