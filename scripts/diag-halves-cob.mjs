#!/usr/bin/env node
/** Cobertura real: quantos jogos do histórico de um time têm linha em match_halves_cache. */
import "dotenv/config";
import pg from "pg";

const nome = process.argv[2] || "Hoffenheim";
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();

const times = await c.query(
  `select league, team_id, team_name, amostra, fetched_at,
          jsonb_array_length(payload) as jogos
     from team_history_cache
    where team_name ilike $1
    order by fetched_at desc limit 6`,
  [`%${nome}%`],
);
console.log("== team_history_cache ==");
console.table(times.rows.map(r => ({ ...r, fetched_at: r.fetched_at?.toISOString?.().slice(0, 16) })));

for (const t of times.rows) {
  const detalhe = await c.query(
    `select (g->>'date')::date as d,
            (g->>'home')  as casa,
            (g->>'id')    as espn_id,
            h.espn_id is not null as tem_ht,
            (h.first_half->'home'->>'corners') as ht_c,
            (h.first_half->'away'->>'corners') as ht_f
       from team_history_cache th,
            jsonb_array_elements(th.payload) g
       left join match_halves_cache h on h.espn_id = (g->>'id')
      where th.id = $1
      order by (g->>'date') desc`,
    [t.league + ":" + t.team_id],
  ).catch(async () => await c.query(
    `select (g->>'date')::date as d, (g->>'home') as casa, (g->>'id') as espn_id,
            h.espn_id is not null as tem_ht
       from team_history_cache th, jsonb_array_elements(th.payload) g
       left join match_halves_cache h on h.espn_id = (g->>'id')
      where th.team_id = $1 and th.league = $2
      order by (g->>'date') desc`, [t.team_id, t.league]));

  const com = detalhe.rows.filter(r => r.tem_ht).length;
  console.log(`\n== ${t.team_name} (${t.league}, ${t.team_id}) — ${detalhe.rows.length} jogos, ${com} com HT ==`);
  console.table(detalhe.rows.slice(0, 12));
}

await c.end();
