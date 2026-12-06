// Trechos extraídos de https://app.duarteai.com/js/props-app-2025.min.js?v=20261205-tnlive (asset público)

const SCORE_OFFSET_PADRAO = 15,
 SCORE_OFFSET_POR_ESPORTE = {
  futebol: 18,
  mlb: 18
 },
 scoreOffsetDe = e => e && null != SCORE_OFFSET_POR_ESPORTE[e.sport] ? SCORE_OFFSET_POR_ESPORTE[e.sport] : SCORE_OFFSET_PADRAO;

function scoreOf(e, t) {
 const a = Number(e);
 return !isFinite(a) || a <= 0 ? e : Math.min(99, Math.round(a) + (null != t ? t : SCORE_OFFSET_PADRAO))
}

function scoreExibidoDe(e) {
 if (!e) return null;
 const t = null != e.confidence_percentage && e.confidence_percentage > 0 ? e.confidence_percentage : e.confidence;
 if (null == t || !isFinite(Number(t))) return null;
 return "futebol" === (e.sport || (void 0 !== currentLeague ? currentLeague : null)) ? Math.round(Number(t)) : scoreOf(t, scoreOffsetDe(e))
}

function _hitRateCapOf(e) {
 try {
  if (!e || e.isLive || null == e.line || !Array.isArray(e.last_values)) return null;
  if (/btts|match_winner|handicap|double_chance|draw_no_bet|1h_winner|scores_both_halves/.test(e.prop_type || "")) return null;
  const t = e.last_values.slice(0, 10).map(Number).filter(e => isFinite(e));
  if (t.length < 5) return null;
  c


// ---- scoreOf
function scoreOf(e, t) {
const a = Number(e);
return !isFinite(a) || a <= 0 ? e : Math.min(99, Math.round(a) + (null != t ? t : SCORE_OFFSET_PADRAO))
}


// ---- scoreExibidoDe
function scoreExibidoDe(e) {
if (!e) return null;
const t = null != e.confidence_percentage && e.confidence_percentage > 0 ? e.confidence_percentage : e.confidence;
if (null == t || !isFinite(Number(t))) return null;
return "futebol" === (e.sport || (void 0 !== currentLeague ? currentLeague : null)) ? Math.round(Number(t)) : scoreOf(t, scoreOffsetDe(e))
}


// ---- _hitRateCapOf
function _hitRateCapOf(e) {
try {
if (!e || e.isLive || null == e.line || !Array.isArray(e.last_values)) return null;
if (/btts|match_winner|handicap|double_chance|draw_no_bet|1h_winner|scores_both_halves/.test(e.prop_type || "")) return null;
const t = e.last_values.slice(0, 10).map(Number).filter(e => isFinite(e));
if (t.length < 5) return null;
const a = Number(e.line);
if (!isFinite(a)) return null;
const n = "under" === e.recommended_direction,
o = 100 * t.filter(e => n ? e < a : e > a).length / t.length,
s = null != e.hit_rate_l10 && isFinite(Number(e.hit_rate_l10)) ? Number(e.hit_rate_l10) : null;
return o <= 20 && (null == s || s <= 35) ? 45 : o <= 35 && (null == s || s <= 45) ? 60 : null
} catch (e) {
return null
}
}


// ---- _confResolve
function _confResolve(e, t = null, a = null) {
if (!e) return {
value: null,
kind: null
};
if (e.player_injured) return {
value: 0,
kind: "score"
};
let n = !0;
if (null != t) n = "over" === t;
else if (void 0 !== currentOddsType) {
const t = "futebol" === currentLeague ? futOverUnder : currentOddsType;
n = "all" !== t ? "over" === t : getBestDirection(e)
} else n = getBestDirection(e);
if (e.conf_v7 && !e.isLive && !e._isLive) {
const t = n ? e.confidence_over : e.confidence_under;
if ("number" == typeof t && t > 0) return {
value: Math.round(t),
kind: "prob"
}
}
if (e.v6 && !e.v6.error) {
const t = n ? e.v6.pillars_over : e.v6.pillars_under;
if (t && "number" == typeof t.confidence) return {
value: Math.min(100, Math.round(t.confidence)),
kind: "prob"
};
if (t && void 0 !== t.total && t.total > 0) {
const e = t.maxScore || 208;
return {
value: Math.min(100, Math.round(t.total / e * 100)),
kind: "score"
}
}
}
const o = n ? e.v5_total_over || e.pillars_total_over : e.v5_total_under || e.pillars_total_under;
if (o && o > 0) return {
value: Math.min(100, Math.round(o / 200 * 100)),
kind: "score"
};
if (e.pillars_total && e.pillars_total > 0) {
const t = e.pillars_max || 200;
return {
value: Math.min(100, Math.round(e.pillars_total / t * 100)),
kind: "score"
}
}
return e.confidence && e.confidence > 0 ? {
value: Math.min(100, Math.round(e.confidence)),
kind: "score"
} : {
value: null,
kind: null
}
}


// ---- _mddBlend
function _mddBlend(e) {
return .6 * _mddPillarsNorm(e) + .4 * (e.matchup_rating_v3 || 0)
}


// ---- _mddPillarsNorm
function _mddPillarsNorm(e) {
const t = e.v6 && e.v6.pillars_over && e.v6.pillars_over.confidence;
if ("number" == typeof t && t > 0) return t;
const a = e.v5_total_over || e.pillars_total_over || e.pillars_total || 0;
return Math.min(100, a / 2)
}


// ---- _mddPassesCore
function _mddPassesCore(e) {
if (!hasCompleteStats(e)) return !1;
const t = parseFloat(e.line) || 0;
if (t <= 0) return !1;
if ((e.hitrate_l5 || e.hit_rate_l5 || 0) < 80) return !1;
if ((e.hitrate_l10 || e.hit_rate_l10 || 0) < 70) return !1;
const a = e.last_values || [];
if (a.length >= 5) {
if (Math.min(...a.slice(0, 10)) < .95 * t) return !1
}
if ((e.edge_percentage || e.edge || 0) < 10) return !1;
if ((e.avg_minutes || 0) < 26) return !1;
const n = e.v6 && e.v6.pillars_over && e.v6.pillars_over.rating || e.pillars_rating || "";
return !!((e.v6 && e.v6.pillars_over && e.v6.pillars_over.confidence || 0) >= 70 || ["ELITE", "FORTE"].includes(String(n).toUpperCase()))
}


// ---- _futCalcProjection
function _futCalcProjection(e, t) {
const {
game: a,
liveProp: n
} = e, o = (parseFloat(n.line), n.current_value || 0), s = (n.prop_type || "").toLowerCase(), r = s.startsWith("1h_"), i = r ? 45 : 90;
let l;
if ("player" === n.kind ? (l = n.minutes_played || 0, 0 === l && (l = null != a.minute ? a.minute : "HT" === a.state ? 45 : 0)) : l = null != a.minute ? a.minute : "HT" === a.state ? 45 : 0, l < 1) return {
projection: o,
pacePerMin: 0,
paceLabel: "inicio"
};
const c = o / l,
d = Math.max(0, i - l),
p = o + c * d,
u = parseFloat(t.projection || t.avg_l10 || 0),
m = _futGetPhase(l, r);
let f = {
early: .3,
mid: .55,
late: .8,
closing: .95
} [m];
u > 0 && o > .7 * u && (f = Math.min(.95, f + .1));
const g = u > 0 ? p * f + u * (1 - f) : p,
h = FUT_STAT_CAPS[s] || 100;
let _;
if (u > 0 && o > u) {
_ = o * (1 + .85 * (l > 0 ? d / l : 1))
} else _ = u > 0 ? 1.6 * u : h;
const b = Math.min(g, h, _);
return {
projection: parseFloat(b.toFixed(2)),
pacePerMin: parseFloat(c.toFixed(3)),
paceLabel: `${c.toFixed(2)}/min`,
elapsed: l,
remaining: d,
baseline: u,
phase: m
}
}


// ---- _devigTwoWay
function _devigTwoWay(e, t) {
const a = Number(e),
n = Number(t);
if (!(a > 1 && n > 1)) return null;
const o = 1 / a,
s = 1 / n,
r = o + s;
return r > 0 ? {
pOver: o / r * 100,
pUnder: s / r * 100
} : null
}


// ---- _futPaceScore
function _futPaceScore(e, t) {
if (t <= 0) return 50;
const a = e / t;
return a >= 1.5 ? 95 : a >= 1.3 ? 80 : a >= 1.15 ? 70 : a >= 1 ? 55 : a >= .85 ? 40 : a >= .7 ? 25 : 10
}


// ---- _futProgressScore
function _futProgressScore(e, t, a) {
if (t <= 0) return 50;
const n = e / t;
return n >= 1 ? 100 : "early" === a ? n >= .5 ? 80 : n >= .3 ? 60 : 40 : "mid" === a ? n >= .7 ? 80 : n >= .5 ? 65 : n >= .3 ? 45 : 25 : "late" === a ? n >= .85 ? 85 : n >= .7 ? 65 : n >= .5 ? 40 : 20 : n >= .95 ? 90 : n >= .85 ? 70 : n >= .7 ? 40 : 10
}


FUT_PHASE_WEIGHTS = {
  early: {
   pace: .2,
   progress: .2,
   context: .3,
   modifier: .3
  },
  mid: {
   pace: .35,
   progress: .3,
   context: .2,
   modifier: .15
  },
  late: {
   pace: .45,
   progress: .35,
   context: .1,
   modifier: .1
  },
  closing: {
   pace: .5,
   progress: .4,
   context: .05,
   modifier: .05
  }
 },
 FUT_THRESHOLDS = {
  early: {
   enter: 72,
   wait: 50
  },
  mid: {
   ente


FUT_THRESHOLDS = {
  early: {
   enter: 72,
   wait: 50
  },
  mid: {
   enter: 66,
   wait: 44
  },
  late: {
   enter: 60,
   wait: 38
  },
  closing: {
   enter: 55,
   wait: 32
  }
 };

function _futGetPhase(e, t) {
 return t ? e < 15 ? "early" : e < 30 ? "mid" : e < 40 ? "late" : "closing" : e < 30 ? "early" : e < 60 ? "mid" : e < 80 ? "late" : "closing"
}

function _futCalcProjection(e, t) {
 const {
  game: a,