#!/usr/bin/env python3
"""
Benchmark Brier Score — BetMines vs Nosso Dixon-Coles vs Mercado (sem vig).

Compara modelos de probabilidade 1X2 sobre os MESMOS jogos encerrados, usando
resultado real (ftScore). Jogo sem ftScore / sem odd é descartado. Nada é inventado.

Modelos avaliados
  A) BetMines        — probabilidade do motor deles (payload `probability`).
  B) Mercado         — odds 1X2 sem vig (normalização proporcional).
  C) Nosso DC-simples— λ = (feitos + sofridos)/2 nos recortes casa/fora. Sem encolhimento.
  D) Nosso DC-strength— λ pela decomposição ataque/defesa de src/lib/hub/model.ts
                        (strength() com encolhimento k=6, clamp 0.45..2.6). Variante
                        fiel ao runHubModel(); factorShift (forma/desfalque/H2H)
                        omitido porque não existe no payload público.
  E) Base-rate       — referência: sempre as frequências empíricas H/D/A da amostra.

Matriz de placar: scoreMatrix() de src/lib/hub/model.ts (Poisson + τ Dixon-Coles),
GRADE_MAX=8, ρ canônico -0.06 (src/lib/model.ts::RHO) e sensibilidade -0.11.

Brier multi-classe (menor = melhor):
  BS = (1/N) Σ_i Σ_c (p_ic − y_ic)^2
Log-loss:
  LL = −(1/N) Σ_i ln p_i,classe_real
"""
import json, math, sys, time, urllib.request, os, hashlib

BASE = "https://api.betmines.com/betmines/v1"
UA = ("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")
GRADE_MAX = 8
RHO_PRIMARY, RHO_ALT = -0.06, -0.11
HERE = os.path.dirname(os.path.abspath(__file__))
IDS_FILE = os.path.join(HERE, "..", "..", ".rea_betmines", "finished_ids.txt")
CACHE = os.path.join(HERE, "..", "..", ".rea_betmines", "api", "_cache.json")

# ---------------- nosso motor (espelhos) -------------------------------------
def poisson(k, lam): return math.exp(-lam) * lam**k / math.factorial(k)

def dixon_coles(h, a, lh, la, rho):           # src/lib/hub/model.ts::dixonColes
    if h == 0 and a == 0: return 1 - lh * la * rho
    if h == 0 and a == 1: return 1 + lh * rho
    if h == 1 and a == 0: return 1 + la * rho
    if h == 1 and a == 1: return 1 - rho
    return 1.0

def score_matrix(xg_h, xg_a, rho):            # src/lib/hub/model.ts::scoreMatrix
    xg_h = min(max(xg_h, 0.01), 8); xg_a = min(max(xg_a, 0.01), 8)
    cells, total = [], 0.0
    for h in range(GRADE_MAX + 1):
        for a in range(GRADE_MAX + 1):
            p = poisson(h, xg_h) * poisson(a, xg_a) * dixon_coles(h, a, xg_h, xg_a, rho)
            p = max(0.0, p); cells.append((h, a, p)); total += p
    H = D = A = 0.0
    for h, a, p in cells:
        p /= total
        if h > a: H += p
        elif h == a: D += p
        else: A += p
    return H, D, A

def strength(observed, league_avg, n):        # src/lib/hub/model.ts::strength
    k = 6
    w = n / (n + k)
    raw = observed / league_avg if league_avg > 0 else 1.0
    return min(max(1 + (raw - 1) * w, 0.45), 2.6)

# ---------------- aquisição ---------------------------------------------------
def fetch(fid):
    url = f"{BASE}/fixtures/info/{fid}"
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read().decode())

def num(x):
    try:
        v = float(x); return v if v > 0 else None
    except (TypeError, ValueError):
        return None

def parse_score(s):
    if not isinstance(s, str) or "-" not in s: return None
    try:
        h, a = s.split("-")[:2]; return int(h), int(a)
    except ValueError:
        return None

def stats(f):
    lt, vt = f.get("localTeam", {}), f.get("visitorTeam", {})
    return {
        "hs": num(lt.get("homeLast10AverageScored")) or num(lt.get("last10AverageScored")),
        "hc": num(lt.get("homeLast10AverageConceded")) or num(lt.get("last10AverageConceded")),
        "as": num(vt.get("awayLast10AverageScored")) or num(vt.get("last10AverageScored")),
        "ac": num(vt.get("awayLast10AverageConceded")) or num(vt.get("last10AverageConceded")),
        "ls_h": num(lt.get("last10AverageScored")), "lc_h": num(lt.get("last10AverageConceded")),
        "ls_a": num(vt.get("last10AverageScored")), "lc_a": num(vt.get("last10AverageConceded")),
    }

def devig(o1, ox, o2):
    if None in (o1, ox, o2): return None
    raw = [1/o1, 1/ox, 1/o2]; s = sum(raw)
    return [x/s for x in raw]

def brier3(probs, idx):
    n = len(probs)
    return sum((p[c] - (1.0 if c == y else 0.0))**2 for p, y in zip(probs, idx) for c in range(3)) / n

def logloss(probs, idx):
    n = len(probs)
    return sum(-math.log(min(max(p[y], 1e-12), 1-1e-12)) for p, y in zip(probs, idx)) / n

def load_cache():
    try: return json.load(open(CACHE))
    except Exception: return {}

def main():
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else 80
    ids = [l.strip() for l in open(IDS_FILE) if l.strip()]
    cache = load_cache()
    raw = []
    for fid in ids:
        if len(raw) >= limit: break
        if fid in cache:
            f = cache[fid]
        else:
            try:
                f = fetch(fid)
            except Exception:
                continue
            cache[fid] = f
            time.sleep(0.12)
            json.dump(cache, open(CACHE, "w"))
            if len(cache) % 10 == 0:
                print(f"  ... {len(cache)} cacheados", file=sys.stderr)
        sc = parse_score(f.get("ftScore"))
        pr = f.get("probability") or {}
        ph, pd, pa = pr.get("home"), pr.get("draw"), pr.get("away")
        o1, ox, o2 = num(f.get("odd1")), num(f.get("oddx")), num(f.get("odd2"))
        st = stats(f)
        if sc is None or None in (ph, pd, pa) or None in st.values(): continue
        h, a = sc
        raw.append({"id": fid, "score": f.get("ftScore"),
                    "outcome": 0 if h > a else (1 if h == a else 2),
                    "betmines": [ph/100, pd/100, pa/100],
                    "market": devig(o1, ox, o2), "st": st})

    # league average goals/game proxy (mesma amostra), para strength()
    # gols por jogo = (gols do mandante + gols do visitante) no recorte casa/fora
    t = [((r["st"]["hs"] + r["st"]["hc"]) + (r["st"]["as"] + r["st"]["ac"])) / 2 for r in raw]
    league_avg = sum(t)/len(t)
    print(f"ligas: league_avg goals/game (proxy) = {league_avg:.3f}", file=sys.stderr)

    rows = []
    for r in raw:
        s = r["st"]
        lh_n = (s["hs"] + s["ac"]) / 2          # DC-simples
        la_n = (s["as"] + s["hc"]) / 2
        base = league_avg / 2                   # gols esperados por lado
        ref = league_avg / 2                    # referência por lado p/ strength()
        atkH, defA = strength(s["hs"], ref, 10), strength(s["ac"], ref, 10)
        atkA, defH = strength(s["as"], ref, 10), strength(s["hc"], ref, 10)
        lh_s, la_s = base*atkH*defA, base*atkA*defH
        if None not in (s["ls_h"], s["lc_h"], s["ls_a"], s["lc_a"]):
            lh_all = base*strength(s["ls_h"], ref, 10)*strength(s["lc_a"], ref, 10)
            la_all = base*strength(s["ls_a"], ref, 10)*strength(s["lc_h"], ref, 10)
        else:
            lh_all, la_all = lh_s, la_s
        if lh_n <= 0 or la_n <= 0:
            continue
        r["lam_n"] = [lh_n, la_n]; r["lam_s"] = [lh_s, la_s]
        r["dc_sim6"]  = list(score_matrix(lh_n, la_n, RHO_PRIMARY))
        r["dc_sim11"] = list(score_matrix(lh_n, la_n, RHO_ALT))
        r["dc_str6"]  = list(score_matrix(lh_s, la_s, RHO_PRIMARY))
        r["dc_str11"] = list(score_matrix(lh_s, la_s, RHO_ALT))
        r["dc_all6"]  = list(score_matrix(lh_all, la_all, RHO_PRIMARY))
        r["lam_all"] = [lh_all, la_all]
        rows.append(r)

    idx = [r["outcome"] for r in rows]
    def M(probs): return {"n": len(probs), "brier": round(brier3(probs, idx), 5), "logloss": round(logloss(probs, idx), 5)}
    def col(k): return [r[k] for r in rows]

    freq = [sum(1 for y in idx if y == c)/len(idx) for c in range(3)]
    base_rate = [freq]*len(rows)

    out = {
        "n_matches": len(rows),
        "league_avg_goals_proxy": round(league_avg, 3),
        "outcome_freq": {"H": round(freq[0],3), "D": round(freq[1],3), "A": round(freq[2],3)},
        "models": {
            "Mercado (sem vig)":            M(col("market")),
            "BetMines":                     M(col("betmines")),
            "Nosso DC-simples (rho=-0.06)": M(col("dc_sim6")),
            "Nosso DC-simples (rho=-0.11)": M(col("dc_sim11")),
            "Nosso DC-strength (rho=-0.06)":M(col("dc_str6")),
            "Nosso DC-strength (rho=-0.11)":M(col("dc_str11")),
            "Nosso DC-overall10 (rho=-0.06)":M(col("dc_all6")),
            "Base-rate (referência)":       M(base_rate),
        },
        "calibration": {k: {
            "mean_H": round(sum(p[0] for p in col(k))/len(rows),3),
            "mean_D": round(sum(p[1] for p in col(k))/len(rows),3),
            "mean_A": round(sum(p[2] for p in col(k))/len(rows),3),
            "mean_max": round(sum(max(p) for p in col(k))/len(rows),3),
        } for k in ["betmines","market","dc_sim6","dc_str6","dc_all6"]},
        "rows": [{**{kk: r[kk] for kk in ("id","score","betmines","market")},
                  "outcome": ["H","D","A"][r["outcome"]],
                  "dc_sim": [round(x,4) for x in r["dc_sim6"]],
                  "dc_str": [round(x,4) for x in r["dc_str6"]],
                  "lam_n":[round(x,3) for x in r["lam_n"]],
                  "lam_s":[round(x,3) for x in r["lam_s"]]} for r in rows],
    }
    print(json.dumps(out["models"], indent=2, ensure_ascii=False))
    print("calibração:", json.dumps(out["calibration"], ensure_ascii=False))
    path = os.path.join(HERE, "evidence", "brier_results.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    json.dump(out, open(path, "w"), ensure_ascii=False, indent=1)
    print("salvo:", path)

if __name__ == "__main__":
    main()
