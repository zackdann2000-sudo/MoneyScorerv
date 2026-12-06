// Brier com BLEND ativo, nos jogos de λ REAL (sem fallback).
// Mistura convexa da src/lib/blend.ts:  p = w·modelo + (1−w)·mercado
// Regra declarada (pesosDoBlend): n<10 → modelo 0.40 · 10–20 linear → 0.70 · n>20 → 0.70.
// Aqui avaliamos a CURVA de w (o tamanho de amostra por jogo não foi persistido
// nas análises legadas), e destacamos o w da faixa aplicável — SEM escolher o melhor w.
//   node --env-file=.env replica/betmines/brier_blend.mjs
import pg from "pg";
import { writeFileSync } from "fs";

const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, statement_timeout: 15000, connectionTimeoutMillis: 8000 });
await c.connect();

const fx = await c.query(`
  select f.id fixture_id, f.home_score_ft hs, f.away_score_ft as_, a.id analysis_id, a.predicted_home_goals plh, a.predicted_away_goals pla
  from hub_fixture f join hub_analysis a on a.fixture_id=f.id
  where f.live_state='FT' and f.home_score_ft is not null
    and a.id=(select max(a2.id) from hub_analysis a2 where a2.fixture_id=f.id)`);
const pr = await c.query(`select analysis_id, selection, probability from hub_prediction where market='1X2'`);
const prod = new Map();
for (const r of pr.rows) { if(!prod.has(r.analysis_id)) prod.set(r.analysis_id,{}); prod.get(r.analysis_id)[r.selection]=Number(r.probability); }
const od = await c.query(`select fixture_id, selection, odds from hub_bookmaker_odd where market='1X2' and odds is not null`);
const mkt = new Map();
for (const r of od.rows) { if(!mkt.has(r.fixture_id)) mkt.set(r.fixture_id,{Home:[],Draw:[],Away:[]}); mkt.get(r.fixture_id)[r.selection]?.push(1/Number(r.odds)); }
const cons = m => { if(!m||!m.Home.length||!m.Draw.length||!m.Away.length) return null; const imp=["Home","Draw","Away"].map(s=>m[s].reduce((a,b)=>a+b,0)/m[s].length); const S=imp.reduce((a,b)=>a+b,0); return imp.map(x=>x/S); };

const SEL=["Home","Draw","Away"];
const fb = (lh,la)=> (lh===1.425&&la===1.282)||(lh===0.57&&la===0.57);
const rows=[];
for (const f of fx.rows) {
  const p=prod.get(f.analysis_id), mk=cons(mkt.get(f.fixture_id));
  if(!p||!p.Home||!p.Draw||!p.Away||!mk) continue;
  if (fb(Number(f.plh),Number(f.pla))) continue;            // só λ REAL
  const y = f.hs>f.as_?0:(f.hs===f.as_?1:2);
  rows.push({ model: SEL.map(s=>Number(p[s])), market: mk, y });
}

const bs=(p,y)=>p.reduce((a,x,cc)=>a+(x-(cc===y?1:0))**2,0);
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const clamp01=v=>Math.min(0.99,Math.max(0.01,v));
const mix=(m,mk,w)=>m.map((x,i)=>clamp01(w*x+(1-w)*mk[i]));

const grid=[0,0.2,0.3,0.4,0.5,0.6,0.7,0.8,1.0];
const curve=grid.map(w=>({ w, brier:+mean(rows.map(r=>bs(mix(r.model,r.market,w),r.y))).toFixed(5) }));

const all=rows.map(r=>r.y);
const res={
  n_real_lambda: rows.length,
  outcome_freq:{H:all.filter(y=>y===0).length,D:all.filter(y=>y===1).length,A:all.filter(y=>y===2).length},
  regra_blend_w_modelo_amostra_curta: 0.4,   // pesosDoBlend: n<10 → 0.40
  brier_curva_w: curve,
  headline: {
    modelo_puro_w1: curve.find(x=>x.w===1).brier,
    blend_regra_w0_4: curve.find(x=>x.w===0.4).brier,
    mercado_puro_w0: curve.find(x=>x.w===0).brier,
  },
};
writeFileSync("replica/betmines/evidence/brier_blend.json", JSON.stringify(res,null,1));
console.log(JSON.stringify(res,null,2));
await c.end();
