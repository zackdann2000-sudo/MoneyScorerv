#!/usr/bin/env node
/** Diagnóstico read-only do cache de 1º tempo (`match_halves_cache`). */
import "dotenv/config";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) { console.error("sem DATABASE_URL"); process.exit(2); }
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();

const q = async (label, sql) => {
  try {
    const r = await c.query(sql);
    console.log(`\n== ${label} ==`);
    console.table(r.rows);
  } catch (e) {
    console.log(`\n== ${label} == ERRO: ${e.message}`);
  }
};

await q("tabela existe?", `select to_regclass('public.match_halves_cache') as t`);
await q("total de linhas", `select count(*)::int as n from match_halves_cache`);
await q("com espn_id preenchido", `select count(*)::int as n, count(first_half)::int as com_ht from match_halves_cache where espn_id is not null and espn_id <> ''`);
await q("ultimas 8 linhas", `select id, espn_id, fixture_id, bzzoiro_event_id, league, match_date::date, (first_half->'home'->>'corners') as ht_casa_c, (first_half->'away'->>'corners') as ht_fora_c, fetched_at from match_halves_cache order by fetched_at desc limit 8`);
await q("por liga", `select league, count(*)::int n from match_halves_cache group by 1 order by 2 desc limit 12`);
await q("hub fixtures FT com bz+espn (pool do cron)", `
  select count(*)::int as n
  from hub_fixture f
  join hub_fixture_source b on b.fixture_id=f.id and b.provider='bzzoiro'
  join hub_fixture_source e on e.fixture_id=f.id and e.provider='espn'
  where f.live_state in ('FT','AET','PEN') and f.match_date >= now() - interval '7 days'
`);

await c.end();
