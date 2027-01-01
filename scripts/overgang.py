"""Engangsjobb: lager den nye loggen av datasettet fra før ombyggingen (grenen `data` til og med 1. januar 2027).

    python scripts/overgang.py <mappe med state/> cache/state

Bare biler i de ti fylkene blir med. Annonsetekst og registreringsnummer leses, men følger ikke med videre.
Biler som alt var borte, hadde bare id og pris, uten merke og fylke, og kan derfor ikke føres over.
"""
from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import fetch_data as fd  # noqa: E402


def fylker(biler: list[dict], kart: dict) -> dict[str, str]:
    """Fylke ut fra stedsnavn, ellers fra nabobilene. Første ekte innhenting retter det som måtte bli feil."""
    buskerud = ("hønefoss", "røyse", "vikersund", "skotselv", "tyristrand", "krøderen", "sokna", "nes i ådal", "geithus", "hallingby", "åmot", "sundvollen")
    kart = {**kart, "oslo": "Oslo", **dict.fromkeys(buskerud, "Buskerud")}
    rute, ut = defaultdict(Counter), {}
    for l in biler:
        fy = kart.get((l.get("loc") or "").lower())
        if fy:
            ut[l["id"]] = fy
            if l.get("lat") and fy != "Oslo":  # Oslo-adresser heter alltid «Oslo», så ukjente stedsnavn ligger utenfor
                rute[round(l["lat"] * 20), round(l["lon"] * 10)][fy] += 1
    for l in biler:
        if l["id"] in ut or not l.get("lat"):
            continue
        x, y = round(l["lat"] * 20), round(l["lon"] * 10)
        for r in range(9):
            c = Counter()
            for a in range(-r, r + 1):
                for b in range(-r, r + 1):
                    c.update(rute.get((x + a, y + b), {}))
            if c:
                ut[l["id"]] = c.most_common(1)[0][0]
                break
    return ut


def main(fra: str, til: str) -> None:
    kilde, mål = Path(fra) / "state", Path(til)
    if (mål / "log.json.gz").exists():
        sys.exit("Loggen finnes allerede. Den blir ikke overskrevet.")
    L = lambda n: json.loads((kilde / n).read_text(encoding="utf-8"))
    rå, hist, gml = L("raw_listings.json"), L("state.json"), L("details.json")
    dag = max(v["l"] for v in hist.values())
    biler = [l for l in rå["listings"] if l["src"] == "finn"]
    fy = fylker(biler, rå["fmap"])
    funnet = {}
    for l in biler:
        if fy.get(l["id"]) not in fd.FYLKER:
            continue
        funnet[l["id"]] = (fy[l["id"]], {
            "id": l["id"], "make": l["make"], "model": l["model"], "model_specification": l["spec"], "year": l["year"], "mileage": l["km"],
            "fuel": l["fuel"], "transmission": l["gear"], "location": l["loc"], "coordinates": {"lat": l["lat"], "lon": l["lon"]},
            "dealer_segment": l["seg"], "organisation_name": l["org"], "warranty_duration": l["wty"], "driving_range": l["range"],
            "image": {"path": l["img"]}, "sales_form": 7 if l["auction"] else 2 if l["newCar"] else 1, "price": {"amount": l["price"]}, "regno": l["regno"]})
    logg: dict = {}
    print(fd.oppdater(logg, funnet, set(), dag))
    etter_id = {l["id"]: l for l in biler}
    wd = {"4": "4", "F": "F", "R": "R"}
    det = {}
    for i, e in logg.items():
        l, h = etter_id[i], hist.get(i)
        if fd.BODY.get(l["body"]) and l["body"] != "Annet":
            e["bo"] = fd.BODY[l["body"]]
        if wd.get(l["wd"]):
            e["wd"] = l["wd"]
        if h:
            pr = [p for p in h["p"] if p[1] >= fd.MIN_PRIS]
            if pr and pr[-1][1] == e["pr"][-1][1]:
                e["pr"] = pr
            e["first"] = h["p"][0][0]
            e["pub"] = min(h["f"], l.get("pub") or h["f"])
        if i in gml:
            det[i] = fd.les_side(e, {**gml[i], "wltp": gml[i].get("wltp")})
    fd.skriv(mål / "log.json.gz", logg)
    fd.skriv(mål / "det.json.gz", det)
    fd.skriv(mål / "days.json", {"_status": {"updated": f"{dag}T12:00+00:00", "failed": []}})
    strom = L("power_hist.json")
    fd.skriv(mål / "power.json", {s: strom[s] for s in fd.priser.SONER if s in strom})
    print(f"{len(logg)} biler i loggen, {len(det)} med lest annonseside", Counter(e["fy"] for e in logg.values()))


if __name__ == "__main__":
    main(*sys.argv[1:3])
