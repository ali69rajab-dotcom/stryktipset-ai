#!/usr/bin/env python3
"""Fetch latest Stryktipset draw from Svenska Spel's currently undocumented public JSON API."""
import json, urllib.request, urllib.error
from datetime import datetime, timezone
from pathlib import Path

BASE = "https://api.spela.svenskaspel.se/draw/1/stryktipset"
OUT = Path(__file__).parent / "docs" / "data"
UA = "StryktipsetAI/1.0 (personal statistics tool)"

def get_json(path):
    req = urllib.request.Request(BASE + path, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as res:
        return json.loads(res.read().decode("utf-8"))

def unwrap_draws(data):
    if isinstance(data, list): return data
    if isinstance(data, dict):
        for key in ("draws", "data", "items", "result"):
            val = data.get(key)
            if isinstance(val, list): return val
            if isinstance(val, dict):
                found = unwrap_draws(val)
                if found: return found
        if "drawNumber" in data: return [data]
    return []

def participant(event, typ):
    match = event.get("match") or {}
    parts = match.get("participants") or []
    if isinstance(parts, dict): return (parts.get(typ) or {}).get("name", "")
    for p in parts:
        if p.get("type") == typ: return p.get("name", "")
    return ""

def num(v):
    try: return float(str(v).replace(",", "."))
    except (TypeError, ValueError): return 0.0

def triple(obj, keys):
    obj = obj or {}
    return [num(obj.get(k)) for k in keys]

def norm(vals):
    s=sum(vals)
    return [v*100/s for v in vals] if s>0 else [0,0,0]

def odds_probs(odds):
    o=triple(odds, ("one","x","two"))
    if not all(x>1 for x in o): return None
    inv=[1/x for x in o]
    return norm(inv)

def parse_draw(draw):
    events=draw.get("drawEvents") or []
    matches=[]
    for ev in sorted(events, key=lambda x: int(x.get("eventNumber", 0))):
        folket=ev.get("svenskaFolket") or {}
        streck=triple(folket, ("one","x","two"))
        if sum(streck)<=0: streck=[33.33,33.34,33.33]
        streck=norm(streck)
        odds=ev.get("odds") or {}
        p=odds_probs(odds)
        source="odds"
        if p is None:
            p=odds_probs(ev.get("startOdds") or {})
        if p is None:
            # Transparent fallback: crowd distribution is a proxy, not an independent forecast.
            p=streck[:]
            source="streck-proxy"
        match=ev.get("match") or {}
        league=match.get("league") or {}
        matches.append({
            "number": ev.get("eventNumber"),
            "home": participant(ev,"home") or "Hemmalag",
            "away": participant(ev,"away") or "Bortalag",
            "league": league.get("name",""),
            "kickoff": match.get("matchStart"),
            "prob": [round(x,2) for x in p],
            "streck": [round(x,2) for x in streck],
            "odds": triple(odds,("one","x","two")),
            "source": source
        })
    return {
        "drawNumber": draw.get("drawNumber"),
        "drawState": draw.get("drawState"),
        "regCloseTime": draw.get("regCloseTime"),
        "rowPrice": draw.get("rowPrice","1,00"),
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "source": "Svenska Spel JSON (inofficiellt gränssnitt)",
        "matches": matches
    }

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    data=get_json("/draws")
    draws=unwrap_draws(data)
    if not draws:
        raise RuntimeError("API:t returnerade ingen öppen omgång. Ingen ny kupong skrevs.")
    # Prefer the newest draw with 13 events, irrespective of wrapper/state labels.
    candidates=[d for d in draws if len(d.get("drawEvents") or [])==13]
    if not candidates: raise RuntimeError("Hittade ingen kupong med exakt 13 matcher.")
    draw=max(candidates,key=lambda d:int(d.get("drawNumber",0)))
    coupon=parse_draw(draw)
    (OUT/"latest.json").write_text(json.dumps(coupon,ensure_ascii=False,indent=2),encoding="utf-8")
    print(f"Saved draw {coupon['drawNumber']} with {len(coupon['matches'])} matches.")
    print(f"Odds-based probabilities: {sum(m['source']=='odds' for m in coupon['matches'])}/13")

if __name__=="__main__": main()
