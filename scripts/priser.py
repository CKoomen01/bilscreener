"""Drivstoff, strøm og bilbestand fra åpne kilder."""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

import requests

UA = {"User-Agent": "bilscreener (privat prosjekt)"}
SONER = {"NO1": "Østlandet", "NO2": "Sørvest (Stavanger og Kristiansand)", "NO5": "Vest (Bergen)"}
FYLKE_SSB = ["11", "42", "46", "03", "32", "31", "33", "39", "40", "34"]


def _ssb(table: str, query: list) -> dict:
    r = requests.post(f"https://data.ssb.no/api/v0/no/table/{table}", headers=UA, timeout=40,
                      json={"query": query, "response": {"format": "json-stat2"}})
    r.raise_for_status()
    return r.json()


def _valg(code, values, filt="item"):
    return {"code": code, "selection": {"filter": filt, "values": values}}


def drivstoff(months: int = 60) -> dict:
    """{'bensin': [[YYYY-MM, kr/l], ...], 'diesel': [...]}"""
    js = _ssb("09654", [_valg("PetroleumProd", ["031", "035"]), _valg("Tid", [str(months)], "top")])
    tid = js["dimension"]["Tid"]["category"]["index"]
    prod = js["dimension"]["PetroleumProd"]["category"]["index"]
    times = sorted(tid, key=tid.get)
    return {navn: [[t.replace("M", "-"), round(float(v), 2)] for i, t in enumerate(times)
                   if (v := js["value"][prod[kode] * len(times) + i]) is not None]
            for kode, navn in (("031", "bensin"), ("035", "diesel"))}


def bestand() -> list:
    """Registrerte personbiler i de ti fylkene samlet: [[år, {bensin, diesel, el, annet}], ...].

    Fylkene har hatt dagens grenser siden 2024, så eldre år er ikke med."""
    js = _ssb("07849", [_valg("Region", FYLKE_SSB), _valg("DrivstoffType", ["1", "2", "3", "4", "5", "6"]),
                        _valg("ContentsCode", ["Personbil1"]), _valg("Tid", ["*"], "all")])
    dims, size = js["id"], js["size"]
    idx = {d: js["dimension"][d]["category"]["index"] for d in dims}
    pos = {d: {i: k for k, i in idx[d].items()} for d in dims}
    ut: dict[str, dict] = {}
    navn = {"1": "bensin", "2": "diesel", "5": "el"}
    regioner: dict[str, set] = {}
    for n, v in enumerate(js["value"]):
        key, rest = {}, n
        for d, s in zip(reversed(dims), reversed(size)):
            key[d] = pos[d][rest % s]
            rest //= s
        if not v:
            continue
        aar, slag = key["Tid"], navn.get(key["DrivstoffType"], "annet")
        regioner.setdefault(aar, set()).add(key["Region"])
        ut.setdefault(aar, {}).setdefault(slag, 0)
        ut[aar][slag] += int(v)
    return [[a, ut[a]] for a in sorted(ut) if len(regioner[a]) == len(FYLKE_SSB)]


def _strom_dag(sone: str, dag: dt.date):
    try:
        r = requests.get(f"https://www.hvakosterstrommen.no/api/v1/prices/{dag.year}/{dag:%m-%d}_{sone}.json", headers=UA, timeout=20)
        xs = [x["NOK_per_kWh"] for x in r.json()] if r.status_code == 200 else []
        return round(sum(xs) / len(xs), 4) if xs else None
    except (requests.RequestException, ValueError, KeyError, TypeError):
        return None


def strom(cache: Path, i_dag: dt.date, dager: int = 400) -> dict:
    """Døgnsnitt uten mva per sone. Hver dag hentes bare én gang."""
    try:
        hist = json.loads(cache.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        hist = {}
    ut = {}
    for sone, navn in SONER.items():
        h = dict(hist.get(sone) or {})
        for bak in range(45):
            d = i_dag - dt.timedelta(days=bak)
            if d.isoformat() not in h and (v := _strom_dag(sone, d)) is not None:
                h[d.isoformat()] = v
        h = {k: h[k] for k in sorted(h)[-dager:]}
        hist[sone] = h
        ks = sorted(h)
        mnd: dict[str, list] = {}
        for k in ks:
            mnd.setdefault(k[:7], []).append(h[k])
        siste = [h[k] for k in ks[-30:]]
        ut[sone] = {"name": navn, "avg30": round(sum(siste) / len(siste), 3) if siste else None,
                    "monthly": [[m, round(sum(v) / len(v), 3)] for m, v in sorted(mnd.items())]}
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps({s: hist[s] for s in SONER}), encoding="utf-8")
    return ut


def alle(cache: Path, forrige: dict, i_dag: dt.date, log=print) -> dict:
    """Feiler en kilde, beholdes forrige tall for den."""
    ut = dict(forrige or {})
    for navn, hent in (("fuel", drivstoff), ("fleet", bestand), ("power", lambda: strom(cache / "power.json", i_dag))):
        try:
            ut[navn] = hent()
        except Exception as e:  # noqa: BLE001
            log(f"  ! {navn}: {type(e).__name__}")
    return ut
