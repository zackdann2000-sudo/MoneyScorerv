// Brier Score do NOSSO modelo de PRODUÇÃO vs MERCADO, em jogos idênticos.
// Lê apenas o banco (hub_analysis / hub_prediction / hub_bookmaker_odd / hub_fixture).
//   node --env-file=.env replica/betmines/brier_production.mjs
// Saída: replica/betmines/evidence/brier_production.json
import pg from "pg";
import { writeFileSync, mkdirSync } from "fs";

const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, statement_timeout: 15000, connectionTimeoutMillis: 8000 });
await c.connect();

// 1) uma análise por fixture (a mais recente) + resultado real
const fx = await c.query(`
  select f.id fixture_id, f.home_score_ft hs, f.away_score_ft as_, f.sportmonks_id,
         a.id analysis_id, a.predicted_home_goals plh, a.predicted_away_goals pla, f.match_date::date d,
         ht.name home, at.name away
  from hub_fixture f
  join hub_analysis a on a.fixture_id = f.id
  join hub_team ht on ht.id = f.home_team_id
  join hub_team at on at.id = f.away_team_id
  where f.live_state='FT' and f.home_score_ft is not null
    and a.id = (select max(a2.id) from hub_analysis a2 where a2.fixture_id=f.id)
`);

// 2) probabilidades de produção (1X2) por analysis_id
const pr = await c.query(`select analysis_id, selection, probability from hub_prediction where market='1X2'`);
const prod = new Map();
for (const r of pr.rows) {
  if (!prod.has(r.analysis_id)) prod.set(r.analysis_id, {});
  prod.get(r.analysis_id)[r.selection] = Number(r.probability);
}

// 3) odds de mercado 1X2 por fixture_id — consenso = média de 1/odd por seleção, depois normaliza
const od = await c.query(`select fixture_id, selection, odds from hub_bookmaker_odd where market='1X2' and odds is not null`);
const mkt = new Map();
for (const r of od.rows) {
  if (!mkt.has(r.fixture_id)) mkt.set(r.fixture_id, { Home: [], Draw: [], Away: [] });
  const m = mkt.get(r.fixture_id);
  if (m[r.selection]) m[r.selection].push(1 / Number(r.odds));
}
function consensus(m) {
  if (!m || !m.Home.length || !m.Draw.length || !m.Away.length) return null;
  const imp = ["Home","Draw","Away"].map(s => m[s].reduce((a,b)=>a+b,0)/m[s].length);
  const s = imp.reduce((a,b)=>a+b,0);
  return { p: imp.map(x=>x/s), books: m.Home.length, overround: s };
}

const SEL = ["Home","Draw","Away"];
const rows = [];
for (const f of fx.rows) {
  const p = prod.get(f.analysis_id);
  const mk = consensus(mkt.get(f.fixture_id));
  if (!p || !p.Home || !p.Draw || !p.Away || !mk) continue;
  const prodP = SEL.map(s => Number(p[s]));
  const hs = f.hs, as_ = f.as_;
  const y = hs > as_ ? 0 : (hs === as_ ? 1 : 2);
  rows.push({ fixture_id: f.fixture_id, d: f.d, home: f.home, away: f.away, score: `${hs}-${as_}`,
              sportmonks_id: f.sportmonks_id, outcome: ["H","D","A"][y],
              fallback: (Number(f.plh)===1.425 && Number(f.pla)===1.282) || (Number(f.plh)===0.57 && Number(f.pla)===0.57),
              production: prodP, market: mk.p, books: mk.books, overround: mk.overround });
}

const idx = rows.map(r => SEL.indexOf(["Home","Draw","Away"][["H","D","A"].indexOf(r.outcome)]));
const Y = rows.map(r => ["H","D","A"].indexOf(r.outcome));
const bs = (p, y) => p.reduce((a, x, cc) => a + (x - (cc===y?1:0))**2, 0);
const ll = (p, y) => -Math.log(Math.min(Math.max(p[y],1e-12),1-1e-12));
const mean = a => a.reduce((x,y)=>x+y,0)/a.length;

const P = rows.map(r => r.production), M = rows.map(r => r.market);
const bP = P.map((p,i)=>bs(p,Y[i])), bM = M.map((p,i)=>bs(p,Y[i]));

// bootstrap pareado da diferença (Produção − Mercado)
let seed = 12345; const rnd = () => (seed = (seed*1103515245+12345) & 0x7fffffff)/0x7fffffff;
const diffs = bP.map((v,i)=>v-bM[i]);
const boots = [];
for (let b=0;b<5000;b++){ let s=0; for(let i=0;i<diffs.length;i++) s+=diffs[Math.floor(rnd()*diffs.length)]; boots.push(s/diffs.length); }
boots.sort((a,b)=>a-b);
const lo = boots[Math.floor(.025*5000)], hi = boots[Math.floor(.975*5000)];

// versão sem as análises de fallback (λ padrão), que contaminam a produção
const keep = rows.map((r,i)=>!r.fallback);
const rowsNoFb = rows.filter(r=>!r.fallback);
const fp = rowsNoFb.map(r=>r.production), fm = rowsNoFb.map(r=>r.market);
const fy = rowsNoFb.map(r=>["H","D","A"].indexOf(r.outcome));
const filt = {
  n: rowsNoFb.length,
  production_brier: rowsNoFb.length? +mean(fp.map((p,i)=>bs(p,fy[i]))).toFixed(5):null,
  market_brier: rowsNoFb.length? +mean(fm.map((p,i)=>bs(p,fy[i]))).toFixed(5):null,
};
const out = {
  n_paired: rows.length,
  n_fallback: rows.filter(r=>r.fallback).length,
  excluindo_fallback: filt,
  outcome_freq: { H: rows.filter(r=>r.outcome==="H").length, D: rows.filter(r=>r.outcome==="D").length, A: rows.filter(r=>r.outcome==="A").length },
  mean_books: +mean(rows.map(r=>r.books)).toFixed(1),
  mean_overround: +mean(rows.map(r=>r.overround)).toFixed(4),
  production: { brier: +mean(bP).toFixed(5), logloss: +mean(P.map((p,i)=>ll(p,Y[i]))).toFixed(5) },
  market:     { brier: +mean(bM).toFixed(5), logloss: +mean(M.map((p,i)=>ll(p,Y[i]))).toFixed(5) },
  paired_diff_prod_minus_market: { mean: +mean(diffs).toFixed(5), ci95: [+lo.toFixed(5), +hi.toFixed(5)],
    significant: (lo>0&&hi>0)||(lo<0&&hi<0) },
  rows,
};
mkdirSync("replica/betmines/evidence", { recursive: true });
writeFileSync("replica/betmines/evidence/brier_production.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify({ n_paired: out.n_paired, outcome_freq: out.outcome_freq, mean_books: out.mean_books, mean_overround: out.mean_overround,
  production: out.production, market: out.market, diff: out.paired_diff_prod_minus_market }, null, 2));
await c.end();
