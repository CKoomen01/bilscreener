"""Ukens utgave. Kommer søndag og dekker de sju hele dagene før. Lages én gang og endres ikke siden."""
from __future__ import annotations

import datetime as dt
from collections import defaultdict
from statistics import median


def pluss(dag: str, n: int) -> str:
    return (dt.date.fromisoformat(dag) + dt.timedelta(days=n)).isoformat()


def siste_sondag(dag: str) -> str:
    d = dt.date.fromisoformat(dag)
    return (d - dt.timedelta(days=(d.weekday() + 1) % 7)).isoformat()


def kort(i: str, e: dict, **ekstra) -> dict:
    lv = e.get("level") or {}
    return {"id": i, **{k: e.get(k) for k in ("mk", "md", "y", "km", "fu", "g", "fy", "loc", "img")}, "p": e["pr"][-1][1],
            "level": {k: lv.get(k) for k in ("lvl", "med", "diff", "n")}, **ekstra}


def utgave(sondag: str, log: dict, det: dict, start: str | None, dekket: int) -> dict:
    fra, til = pluss(sondag, -7), pluss(sondag, -1)
    i_uken = lambda d: bool(d) and fra <= d <= til
    nye, kutt, borte = [], [], []
    for i, e in log.items():
        if e.get("dup") or e.get("ex") or (det.get(i) or {}).get("country", "Norge") != "Norge":
            continue
        if i_uken(e.get("pub")):
            nye.append((i, e))
        if e.get("st") and i_uken(e.get("gone")):
            borte.append((i, e))
        for (_, a), (d, b) in zip(e["pr"], e["pr"][1:]):
            if b < a and i_uken(d):
                kutt.append((b / a - 1, i, e, a, b, d))
    aktive = [(i, e) for i, e in nye if not e.get("st")]
    funn = [(i, e) for i, e in aktive if (e.get("level") or {}).get("lvl") == "billig" and i in det]
    topp_funn = [x for x in funn if x[1]["level"]["diff"] > -0.35 and x[1]["level"]["n"] >= 10]  # større avvik er oftere feil enn kupp
    topp_funn.sort(key=lambda x: x[1]["level"]["diff"])
    # Prisfall over 40 % er som regel en rettet skrivefeil, ikke et avslag
    topp, sett = [], set()
    for k in sorted(kutt, key=lambda x: (x[0], x[1])):
        if k[0] > -0.4 and k[1] not in sett and not k[2].get("st"):
            sett.add(k[1])
            topp.append(k)
    dager = lambda e: (dt.date.fromisoformat(e["gone"]) - dt.date.fromisoformat(e["pub"])).days
    modeller = defaultdict(list)
    for _, e in borte:
        if e.get("pub") and e["gone"] >= e["pub"]:
            modeller[e["mk"], e["md"]].append(dager(e))
    raske = sorted(((median(v), -len(v), mk, md) for (mk, md), v in modeller.items() if len(v) >= 10))
    alle_dager = [d for v in modeller.values() for d in v]
    return {
        "day": sondag, "from": fra, "to": til, "covered": dekket, "partial": not start or fra < start,
        "fresh": len(nye), "cheap": len(funn), "cuts": len({k[1] for k in kutt}), "gone": len(borte),
        "days": round(median(alle_dager)) if len(alle_dager) >= 10 else None,
        "finds": [kort(i, e) for i, e in topp_funn[:7]],
        "topCuts": [kort(i, e, was=a, drop=round(r, 4), date=d) for r, i, e, a, b, d in topp[:6]],
        "fast": [{"mk": mk, "md": md, "days": round(d), "n": -n} for d, n, mk, md in raske[:6]],
    }
