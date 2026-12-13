#!/usr/bin/env node
import "dotenv/config";
import pg from "pg";
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
const q = async (l, s, p) => { const r = await c.query(s, p); console.log(`\n== ${l} ==`); console.table(r.rows); };

await q("agora", `select now() as agora, (now() at time zone 'utc')::date as hoje_utc`);
await q("execucoes do cron halves (por dia)", `select (fetched_at at time zone 'utc')::date as dia, count(*)::int as linhas, min(fetched_at) as primeira, max(fetched_at) as ultima from match_halves_cache group by 1 order by 1 desc`);
await q("cobertura global: jogos de historico com HT", `
  select count(*)::int as jogos_hist,
         count(h.id)::int as com_ht
  from team_history_cache th, jsonb_array_elements(th.payload) g
  left join match_halves_cache h on h.espn_id = (g->>'id')
`);
await q("pool elegivel agora (FT, bz+espn, 7d)", `
  select count(*)::int as n from hub_fixture f
   join hub_fixture_source b on b.fixture_id=f.id and b.provider='bzzoiro'
   join hub_fixture_source e on e.fixture_id=f.id and e.provider='espn'
  where f.live_state in ('FT','AET','PEN') and f.match_date >= now() - interval '7 days'
`);
await q("pool NAO sincronizado (o que o cron pegaria hoje)", `
  select count(*)::int as n from hub_fixture f
   join hub_fixture_source b on b.fixture_id=f.id and b.provider='bzzoiro'
   join hub_fixture_source e on e.fixture_id=f.id and e.provider='espn'
   left join match_halves_cache h on h.fixture_id=f.id
  where f.live_state in ('FT','AET','PEN') and f.match_date >= now() - interval '2 days'
    and h.id is null
`);
await q("ligas do pool nao sincronizado", `
  select l.name as liga, count(*)::int as n from hub_fixture f
   join hub_league l on l.id=f.league_id
   join hub_fixture_source b on b.fixture_id=f.id and b.provider='bzzoiro'
   join hub_fixture_source e on e.fixture_id=f.id and e.provider='espn'
   left join match_halves_cache h on h.fixture_id=f.id
  where f.live_state in ('FT','AET','PEN') and f.match_date >= now() - interval '2 days'
    and h.id is null
  group by 1 order by 2 desc limit 15
`);
await c.end();
