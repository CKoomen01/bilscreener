"""Henter bruktbiler i de ti fylkene, fører loggen og lager datafilene nettsiden leser.

    python scripts/fetch_data.py --out public/data --cache cache/state
    python scripts/fetch_data.py --out public/data --cache cache/state --offline   # bare regn på nytt
"""
from __future__ import annotations

import argparse
import datetime as dt
import gzip
import hashlib
import hmac
import json
import os
import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import finn  # noqa: E402
import priser  # noqa: E402
import tekst  # noqa: E402
import uke  # noqa: E402
import vurdering  # noqa: E402

FYLKER = list(finn.FYLKER)
MIN_PRIS = 5000  # lavere er plassholdere som «1 kr»
BORTE_DAGER = 60
EPOKE = dt.date(2020, 1, 1)
FUEL = {"bensin": "B", "gass+bensin": "B", "etanol (ffv, e85)": "B", "gass (cng)": "B", "diesel": "D", "el": "E", "hybrid bensin": "HB",
        "hybrid diesel": "HD", "plug-in bensin": "PB", "plug-in diesel": "PD", "hydrogen": "H2"}
GRUPPE = {"E": "el", "B": "bensin", "D": "diesel", "HB": "hybrid", "HD": "hybrid", "PB": "ladbar", "PD": "ladbar"}
BODY = {"SUV/Offroad": "S", "Stasjonsvogn": "V", "Kombi 5-dørs": "K5", "Kombi 3-dørs": "K3", "Sedan": "Se", "Flerbruksbil": "F",
        "Coupe": "C", "Cabriolet": "Ca", "Pickup": "P", "Kasse": "Ka", "Annet": "A"}
SELGER = {"Privat": "P", "Merkeforhandler": "M"}
COLS = ["id", "mk", "md", "y", "km", "p", "fu", "g", "bo", "wd", "fy", "loc", "la", "lo", "sg", "org", "pub", "img", "lvl", "med", "diff",
        "n", "sus", "ex", "chk", "w", "r", "pr", "rl", "also", "miss"]

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def log(*a):
    print(*a, flush=True)


def norsk_dag() -> str:
    try:
        from zoneinfo import ZoneInfo
        return dt.datetime.now(ZoneInfo("Europe/Oslo")).date().isoformat()
    except Exception:  # noqa: BLE001  Windows uten tidssonedata
        return dt.datetime.now(dt.timezone(dt.timedelta(hours=1))).date().isoformat()


def dagnr(d):
    return (dt.date.fromisoformat(d) - EPOKE).days if d else None


def les(p: Path, standard):
    """Manglende fil gir standard. En ødelagt fil stopper kjøringen, så den aldri blir overskrevet."""
    if not p.exists():
        return standard
    rå = p.read_bytes()
    return json.loads(gzip.decompress(rå) if p.suffix == ".gz" else rå)


def skriv(p: Path, obj) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    b = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_bytes(gzip.compress(b, 9, mtime=0) if p.suffix == ".gz" else b)
    os.replace(tmp, p)


# ---------- Fra søket til loggen ----------

def utenfor(d: dict) -> bool:
    """Fylkeskontroll nummer to: sted eller kartposisjon sier at bilen står nord for området eller i utlandet."""
    c = d.get("coordinates") or {}
    la, lo = c.get("lat"), c.get("lon")
    if (d.get("location") or "").strip().lower() == "utlandet":
        return True
    return bool(la and lo) and (not (57.9 <= la <= 62.75 and 4.3 <= lo <= 12.95) or (la > 62.25 and lo < 9))


def firma(navn) -> str | None:
    """Firmanavn uten e-post og telefon, som noen forhandlere skriver inn der."""
    navn = re.sub(r"\S+@\S+|(?:\+47 ?)?\b(?:\d ?){8}\b", " ", navn or "")
    return re.sub(r"\s+", " ", navn).strip(" -,|/")[:60] or None


def fakta(d: dict, fylke: str) -> dict | None:
    """Feltene vi beholder fra et søketreff. Tittel og modellspesifikasjon leses, men lagres ikke."""
    mk, y = (d.get("make") or "").strip(), d.get("year")
    if not mk or not y or utenfor(d):
        return None
    privat = d.get("dealer_segment") == "Privat"
    km = d.get("mileage")
    c = d.get("coordinates") or {}
    plass = 2 if privat else 4
    bilde = (d.get("image") or {}).get("path") or ""
    egen = f"item/{d['id']}/"
    ts = d.get("timestamp")
    f = {
        "mk": mk, "md": (d.get("model") or "").strip(), "y": int(y), "km": int(km) if km is not None else None,
        "fu": FUEL.get((d.get("fuel") or "").lower(), "A"), "g": {"Automat": "A", "Manuell": "M"}.get(d.get("transmission") or ""),
        "fy": fylke, "loc": d.get("location") or None, "la": round(c["lat"], plass) if c.get("lat") else None,
        "lo": round(c["lon"], plass) if c.get("lon") else None, "sg": SELGER.get(d.get("dealer_segment") or "", "F"),
        "org": None if privat else firma(d.get("organisation_name")), "w": d.get("warranty_duration") or None,
        "r": d.get("driving_range") or None, "img": bilde[len(egen):] if bilde.startswith(egen) else bilde or None,
    }
    if ts:
        f["pub"] = dt.datetime.fromtimestamp(ts / 1000, dt.timezone(dt.timedelta(hours=1))).date().isoformat()
    ex = {2: "nybil", 5: "leasing", 7: "auksjon"}.get(d.get("sales_form"))
    spes = d.get("model_specification") or ""
    f["ex"] = ex or ("leasing" if tekst.leasing_ord(spes) else "skade" if tekst.skade_ord(spes) else None)
    return f


def pris(d: dict):
    a = (d.get("price") or {}).get("amount")
    return int(a) if a and a >= MIN_PRIS else None


def kjennemerke(d: dict) -> str | None:
    v, r = (re.sub(r"[^A-Z0-9]", "", (d.get(k) or "").upper()) for k in ("chassis_number", "regno"))
    return v if len(v) >= 11 else r if len(r) >= 5 else None


def avtrykk(nokkel: str, merke: str) -> str:
    return hmac.new(nokkel.encode(), merke.encode(), hashlib.sha256).hexdigest()[:20]


def oppdater(logg: dict, funnet: dict[str, tuple[str, dict]], hele: set[str], dag: str, nokkel: str = "") -> dict:
    """Fører dagens funn inn i loggen. `hele` er fylkene som ble hentet fullstendig i dag."""
    tall = Counter()
    merker = defaultdict(list)
    for i, (fylke, d) in funnet.items():
        f, p = fakta(d, fylke), pris(d)
        e = logg.get(i)
        if not f or (not e and not p):
            tall["hoppet over"] += 1
            continue
        if not e:
            e = logg[i] = {"first": dag, "pr": []}
            tall["nye"] += 1
        pub = min(x for x in (e.get("pub"), f.get("pub"), dag) if x)
        kjent = {k: e.get(k) for k in ("bo", "wd")}
        e.update(f, pub=pub, seen=dag, **{k: v for k, v in kjent.items() if v})
        for k in ("st", "gone", "miss", "dup"):
            e.pop(k, None)
        if p and (not e["pr"] or e["pr"][-1][1] != p):
            if e["pr"] and e["pr"][-1][0] == dag:
                e["pr"].pop()
            if not e["pr"] or e["pr"][-1][1] != p:
                e["pr"].append([dag, p])
        m = kjennemerke(d)
        if m:
            merker[m].append(i)
            if nokkel:
                e["fp"] = avtrykk(nokkel, m)
        for k in [k for k, v in e.items() if v is None]:
            del e[k]
    # Samme bil i flere annonser: den billigste vises og teller, de andre blir stående i loggen
    for ids in merker.values():
        if len(ids) > 1:
            ids.sort(key=lambda i: (logg[i]["pr"][-1][1], int(i)))
            for i in ids[1:]:
                logg[i]["dup"] = ids[0]
                tall["dubletter"] += 1
    erstattet = {e["dup"]: i for i, e in logg.items() if e.get("dup") and not e.get("st") and e.get("seen") == dag}
    for i, e in logg.items():
        if e.get("st") or i in funnet or e["fy"] not in hele:
            continue
        if e.get("miss") and e["miss"] < dag:
            e["st"], e["gone"] = "borte", e.pop("miss")
            if i in erstattet:
                e["dup"] = erstattet[i]  # bilen ligger fortsatt ute i en annen annonse
            tall["borte"] += 1
        else:
            e.setdefault("miss", dag)
    return dict(tall)


def finn_igjen(logg: dict) -> int:
    """Biler som er lagt ut på nytt, kjent igjen på det nøklede avtrykket."""
    gamle = defaultdict(list)
    for i, e in logg.items():
        if e.get("st") and e.get("fp") and not e.get("dup"):
            gamle[e["fp"]].append((e["gone"], i))
    n = 0
    for i, e in logg.items():
        if e.get("st") or e.get("dup") or not e.get("fp") or e.get("rl"):
            continue
        frist = uke.pluss(e["first"], 3)
        treff = [(g, j) for g, j in gamle.get(e["fp"], []) if j != i and g <= frist and logg[j]["pub"] < e["pub"]]
        if treff:
            g, j = max(treff)
            e["rl"] = {"id": j, "pub": logg[j]["pub"], "gone": g, "price": logg[j]["pr"][-1][1]}
            n += 1
    return n


# ---------- Annonsesider ----------

def i_utlandet(d: dict | None) -> bool:
    """Annonsen ligger under et norsk fylke, men siden sier at bilen står i et annet land."""
    return bool(d and d.get("country") and d["country"] != "Norge")


def les_side(e: dict, rå: dict) -> dict:
    """Legger karosseri og hjuldrift i loggen, og gir fakta til det.json."""
    if BODY.get(rå.get("body")):
        e["bo"] = BODY[rå["body"]]
    if rå.get("wd"):
        e["wd"] = rå["wd"]
    if rå.get("wltp") and not e.get("r"):
        e["r"] = rå["wltp"]
    return tekst.les(rå)


def koe(logg: dict, det: dict, dag: str) -> list[str]:
    """Nye annonser først, så de som ser billige ut, så resten fra nyest til eldst. Biler merket med skade av en eldre regel leses på nytt."""
    gammel = {i for i, d in det.items() if d.get("ex") == "skade" and d.get("regel") != tekst.SKADEREGEL}
    nylig = uke.pluss(dag, -3)
    ids = [i for i, e in logg.items() if not e.get("st") and not e.get("miss") and not e.get("dup") and (i not in det or i in gammel)]
    return sorted(ids, key=lambda i: (logg[i]["pub"] < nylig and i not in gammel, (logg[i].get("level") or {}).get("lvl") != "billig", -dagnr(logg[i]["pub"]), i))


def vurder(logg: dict, det: dict) -> list[dict]:
    aktive = []
    for i, e in logg.items():
        e.pop("level", None)
        if not e.get("st") and e.get("pr") and not i_utlandet(det.get(i)):
            aktive.append({**{k: e.get(k) for k in ("mk", "md", "y", "km", "fu", "g", "dup", "wd")}, "p": e["pr"][-1][1],
                           "ex": e.get("ex") or (det.get(i) or {}).get("ex"), "id": i})
    vurdering.sett_nivaa(aktive)
    for c in aktive:
        logg[c["id"]]["level"] = c["level"]
    return aktive


# ---------- Utdata ----------

def tabell(rader: list[tuple[str, dict]], det: dict, andre: dict, cols: list[str]) -> dict:
    ordbok = {k: {} for k in ("mk", "md", "loc", "org")}
    nr = lambda k, v: None if v is None else ordbok[k].setdefault(v, len(ordbok[k]))
    ut = []
    for i, e in rader:
        lv, d = e.get("level") or {}, det.get(i)
        rl = e.get("rl")
        r = {**e, "id": int(i), "p": e["pr"][-1][1], "fy": FYLKER.index(e["fy"]), "pub": dagnr(e["pub"]),
             **{k: nr(k, e.get(k)) for k in ordbok}, "lvl": lv.get("lvl"), "med": lv.get("med"), "n": lv.get("n"),
             "diff": round(lv["diff"] * 1000) if lv.get("diff") is not None else None, "sus": 1 if lv.get("sus") else None,
             "ex": e.get("ex") or (d or {}).get("ex"), "chk": 1 if d else None, "miss": 1 if e.get("miss") else None,
             "pr": [[dagnr(a), b] for a, b in e["pr"]] if len(e["pr"]) > 1 else None,
             "rl": [dagnr(rl["pub"]), dagnr(rl["gone"]), rl["price"]] if rl else None,
             "also": [int(x) for x in andre.get(i, [])[:4]] or None}
        if e.get("gone"):
            r["gd"], r["days"] = dagnr(e["gone"]), max(0, dagnr(e["gone"]) - dagnr(e["pub"]))
        rad = [r.get(k) for k in cols]
        while rad and rad[-1] is None:
            rad.pop()
        ut.append(rad)
    return {"cols": cols, "dict": {k: list(v) for k, v in ordbok.items()}, "rows": ut}


def utvikling(logg: dict, dager: dict, start: str | None, dag: str, det: dict) -> dict:
    """Antall per dag fra loggen. Dager uten fullstendig innhenting er null."""
    if not start:
        return {"dates": [], "series": {}}
    n = (dt.date.fromisoformat(dag) - dt.date.fromisoformat(start)).days + 1
    datoer = [uke.pluss(start, k) for k in range(n)]
    pos = {d: k for k, d in enumerate(datoer)}
    tom = lambda: {k: [0] * (n + 1) for k in ("n", "new", "gone", "cuts")}
    serier = defaultdict(tom)
    for fy in [*range(len(FYLKER)), "*"]:
        for g in [*dict.fromkeys(GRUPPE.values()), "*"]:
            serier[f"{fy}|{g}"]
    for i, e in logg.items():
        if e.get("dup") or not e.get("pr") or i_utlandet(det.get(i)):
            continue
        fy, g = FYLKER.index(e["fy"]), GRUPPE.get(e["fu"])
        if e.get("gone") and e["gone"] < start:
            continue
        for k in {f"{fy}|*", "*|*", *([f"{fy}|{g}", f"*|{g}"] if g else [])}:
            s = serier[k]
            s["n"][max(0, pos.get(e["first"], 0))] += 1
            if e.get("gone") in pos:
                s["n"][pos[e["gone"]]] -= 1
                s["gone"][pos[e["gone"]]] += 1
            if e["first"] in pos and e["first"] > start:
                s["new"][pos[e["first"]]] += 1
            for (_, a), (d, b) in zip(e["pr"], e["pr"][1:]):
                if b < a and d in pos:
                    s["cuts"][pos[d]] += 1
    ut = {}
    for k, s in serier.items():
        fy = k.split("|")[0]
        krav = FYLKER if fy == "*" else [FYLKER[int(fy)]]
        ok = [all(d in dager.get(f, []) for f in krav) for d in datoer]
        lop, rad = 0, {"n": []}
        for j in range(n):
            lop += s["n"][j]
            rad["n"].append(lop if ok[j] else None)
        for f in ("new", "gone", "cuts"):
            # Første dag er utgangspunktet. Borte krever to innhentinger og er ukjent for siste dag.
            rad[f] = [None if not ok[j] or j == 0 or (f == "gone" and j == n - 1) else s[f][j] for j in range(n)]
        ut[k] = rad
    return {"dates": datoer, "series": ut}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="public/data")
    ap.add_argument("--cache", default="cache/state")
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--max-items", type=int, default=1800)
    ap.add_argument("--time-budget", type=float, default=130, help="minutter")
    ap.add_argument("--fylker", nargs="*", choices=FYLKER, help="bare disse (til prøving)")
    a = ap.parse_args(argv)
    ut, cache, t0 = Path(a.out), Path(a.cache), time.time()
    slutt = t0 + a.time_budget * 60
    dag = norsk_dag()
    nokkel = os.environ.get("BIL_NOKKEL", "").strip()

    logg, det = les(cache / "log.json.gz", {}), les(cache / "det.json.gz", {})
    dager = les(cache / "days.json", {})
    status = dager.setdefault("_status", {})

    if not a.offline:
        sperret, feilet = False, []
        funnet, hele = {}, set()
        for fylke in a.fylker or FYLKER:
            if dag in dager.get(fylke, []):
                continue
            if sperret:
                feilet.append(fylke)
                continue
            try:
                docs, total = finn.crawl(fylke, deadline=slutt - 30 * 60)
                funnet.update({i: (fylke, d) for i, d in docs.items()})
                if total and len(docs) >= 0.97 * total:
                    hele.add(fylke)
                else:
                    feilet.append(fylke)
                log(f"{fylke}: {len(docs)} av {total}")
            except finn.Blocked as e:
                sperret = True
                feilet.append(fylke)
                log(f"Finn svarte med sperre ({e}). Stopper all henting.")
            except (finn.FetchError, finn.TimeUp) as e:
                feilet.append(fylke)
                log(f"{fylke}: feilet ({type(e).__name__})")
        log("Loggen:", oppdater(logg, funnet, hele, dag, nokkel), f"{finn.request_count()} kall")
        for f in hele:
            dager[f] = sorted({*dager.get(f, []), dag})
        vurder(logg, det)
        feil_paa_rad = lest = 0
        for i in koe(logg, det, dag)[:a.max_items]:
            if sperret or feil_paa_rad >= 8 or time.time() > slutt:
                break
            try:
                rå = finn.item(i)
                feil_paa_rad = 0
            except finn.Blocked as e:
                log(f"Finn svarte med sperre ({e}). Stopper.")
                break
            except finn.FetchError:
                feil_paa_rad += 1
                continue
            if rå:
                det[i] = les_side(logg[i], rå)
                lest += 1
        log(f"Annonsesider lest: {lest}")
        status.update(updated=dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes"), failed=feilet)
        if nokkel:
            log(f"Lagt ut på nytt: {finn_igjen(logg)}")
        else:
            log("BIL_NOKKEL er ikke satt. Biler som er lagt ut på nytt, blir ikke kjent igjen.")
        gammel = uke.pluss(dag, -BORTE_DAGER)
        det = {i: d for i, d in det.items() if i in logg and (not logg[i].get("st") or logg[i]["gone"] >= gammel)}

    vurderte = vurder(logg, det)
    fullstendig = set.intersection(*(set(dager.get(f, [])) for f in FYLKER))
    alle_dager = {d for f in FYLKER for d in dager.get(f, [])}
    start = min(alle_dager) if alle_dager else None
    siste = max(alle_dager) if alle_dager else dag

    uker = les(cache / "weeks.json", [])
    sondag = uke.siste_sondag(dag if a.offline or not alle_dager else siste)
    if (not alle_dager or siste >= sondag) and not any(u["day"] == sondag for u in uker):
        dekket = sum(uke.pluss(sondag, -k) in fullstendig for k in range(1, 8))
        uker.insert(0, uke.utgave(sondag, logg, det, start, dekket))

    forrige = les(ut / "market.json", {}) or les(cache.parent / "public/market.json", {})
    marked = forrige if a.offline and forrige else priser.alle(cache, forrige, dt.date.fromisoformat(dag), log)

    andre = defaultdict(list)
    for i, e in logg.items():
        if e.get("dup") and not e.get("st"):
            andre[e["dup"]].append(i)
    aktive = [(i, e) for i, e in logg.items() if not e.get("st") and not e.get("dup") and e.get("pr") and not i_utlandet(det.get(i))]
    grense = uke.pluss(siste, -BORTE_DAGER)
    borte = sorted(((i, e) for i, e in logg.items() if e.get("st") and not e.get("dup") and e.get("pr") and e["gone"] >= grense and not i_utlandet(det.get(i))), key=lambda x: x[1]["gone"], reverse=True)
    skriv(ut / "cars.json", tabell(aktive, det, andre, COLS))
    skriv(ut / "gone.json", tabell(borte, det, {}, COLS + ["gd", "days"]))
    ref = vurdering.forskjeller(vurderte, det)
    biter = defaultdict(dict)
    for i, _ in aktive + borte:
        if i in det:
            biter[i[-2:]][i] = {k: v for k, v in det[i].items() if k not in ("ex", "regel")}
            if i in ref:
                biter[i[-2:]][i]["ref"] = ref[i]
    for k in range(100):
        skriv(ut / "det" / f"{k:02}.json", biter.get(f"{k:02}", {}))
    skriv(ut / "weeks.json", uker)
    skriv(ut / "trends.json", utvikling(logg, dager, start, siste, det))
    skriv(ut / "market.json", marked)
    antall = Counter(e["fy"] for _, e in aktive)
    meta = {"updated": status.get("updated"), "lastOk": max(fullstendig) if fullstendig else None, "failed": status.get("failed") or [],
            "stale": bool(status.get("failed")), "count": len(aktive), "gone": len(borte), "read": sum(i in det for i, _ in aktive),
            "start": start, "relist": any("fp" in e for _, e in aktive), "fylker": {f: antall[f] for f in FYLKER}}
    skriv(ut / "meta.json", meta)
    for e in logg.values():
        e.pop("level", None)
    if not a.offline or not (cache / "weeks.json").exists():
        skriv(cache / "log.json.gz", logg)
        skriv(cache / "det.json.gz", det)
        skriv(cache / "days.json", dager)
        skriv(cache / "weeks.json", uker)
    log(f"Ferdig: {len(aktive)} biler ute, {len(borte)} borte siste {BORTE_DAGER} dager, {meta['read']} annonsesider lest, {int(time.time() - t0)} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
