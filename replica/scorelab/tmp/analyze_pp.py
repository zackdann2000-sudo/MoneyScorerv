import json,glob,os,re,statistics
rows=[]
for f in glob.glob('web/pp/*.json'):
    try: d=json.load(open(f,encoding='utf-8'))
    except Exception: continue
    for p in (d.get('premium_picks') or []):
        rows.append(p)
print("total pick rows (incl. duplicates):", len(rows))
# dedupe by (match_id, market_key)
uniq={}
for p in rows:
    uniq[(p.get('match_id'),p.get('market_key'))]=p
rows=list(uniq.values())
print("unique picks:", len(rows))
settled=[p for p in rows if p.get('status') in ('won','lost')]
print("settled:", len(settled), "won:", sum(1 for p in settled if p['status']=='won'),
      "lost:", sum(1 for p in settled if p['status']=='lost'))
print("pending/other:", len(rows)-len(settled))
# dedupe: the same pick appears once per week-file; also market+match dup across leagues? already keyed
def roi(ps):
    stake=0.0; ret=0.0
    for p in ps:
        o=p.get('odds')
        if not o: continue
        stake+=1.0
        if p['status']=='won': ret+=float(o)
    return stake,ret
st,re_=roi(settled)
print(f"\nROI @ published odds: stake={st:.0f} units return={re_:.1f} profit={re_-st:+.1f} ROI={(re_-st)/st*100:+.2f}%")
# calibration: stated probability in detail "Olasılık: %69.2"
def prob(p):
    m=re.search(r'%\s*([0-9]+(?:\.[0-9]+)?)', str(p.get('detail') or ''))
    return float(m.group(1))/100 if m else None
withp=[p for p in settled if prob(p)]
print("settled with stated probability:", len(withp))
if withp:
    buckets={}
    for p in withp:
        b=round(prob(p)*10)/10
        buckets.setdefault(b,[]).append(p)
    print("\ncalibration (stated prob -> actual hit rate):")
    for b in sorted(buckets):
        ps=buckets[b]
        if len(ps)<20: continue
        hr=sum(1 for x in ps if x['status']=='won')/len(ps)
        print(f"  stated {b*100:5.1f}%  n={len(ps):5d}  actual {hr*100:5.1f}%  gap {(hr-b)*100:+5.1f}pp")
    tot=len(withp); hr=sum(1 for x in withp if x['status']=='won')/tot
    mp=sum(prob(p) for p in withp)/tot
    print(f"\n  OVERALL stated avg {mp*100:.1f}%  vs actual {hr*100:.1f}%  gap {(hr-mp)*100:+.1f}pp")
# by market
print("\nby market (n>=100):")
mk={}
for p in settled: mk.setdefault(p.get('market_key'),[]).append(p)
for k,ps in sorted(mk.items(),key=lambda x:-len(x[1])):
    if len(ps)<100: continue
    hr=sum(1 for x in ps if x['status']=='won')/len(ps)
    st2,re2=roi(ps)
    avg_odds=sum(float(p['odds']) for p in ps if p.get('odds'))/max(1,len([p for p in ps if p.get('odds')]))
    print(f"  {k:20s} n={len(ps):5d} hit={hr*100:5.1f}% avgOdds={avg_odds:.2f} roi={(re2-st2)/st2*100:+6.2f}%")
# break-even check
print("\nbreak-even hit rate per avg odds:")
for k,ps in sorted(mk.items(),key=lambda x:-len(x[1])):
    if len(ps)<200: continue
    os_=[float(p['odds']) for p in ps if p.get('odds')]
    if not os_: continue
    ao=sum(os_)/len(os_)
    print(f"  {k:20s} avgOdds={ao:.2f} -> breakeven {100/ao:5.1f}%")
