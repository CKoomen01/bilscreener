"""Henter bilannonser fra Finn.no, skånsomt.

Bare søket og annonsesidene brukes. Kallene går ett og ett med minst 1,2 s pause. Svarer Finn
403 eller 429, stopper all henting for resten av kjøringen. Sperren blir aldri forsøkt omgått.

Et søk viser høyst 50 sider à 50 biler. Hvert fylke deles derfor etter drivstoff og pris til alt får plass.
Vi deler ikke etter karosseri: Finn mangler karosseri på noen biler, og da ville de falt ut.
"""
from __future__ import annotations

import html as htmllib
import random
import re
import time
from urllib.parse import urlsplit

import requests

BASE = "https://www.finn.no"
SEARCH_PATH = "/mobility/search/api/search/SEARCH_ID_CAR_USED"
ITEM_PATH = "/mobility/item/"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
    "Accept-Language": "nb-NO,nb;q=0.9,no;q=0.8,en;q=0.5",
}
MIN_DELAY = 1.2  # sekunder mellom forespørsler, kan ikke settes lavere
CAP = 50 * 50
TOPP = 20_000_000
GRUNNSOK = {"registration_class": 1, "sales_form": [1, 2, 7]}  # bruktbil, nybil og auksjon, ikke leasing

# Navn -> Finns kode. Rekkefølgen er også nummeret fylket har i datafilene.
FYLKER = {
    "Rogaland": "0.20012", "Agder": "0.22042", "Vestland": "0.22046", "Oslo": "0.20061", "Akershus": "0.20003",
    "Østfold": "0.20002", "Buskerud": "0.20007", "Vestfold": "0.20008", "Telemark": "0.20009", "Innlandet": "0.22034",
}

_session = requests.Session()
_session.headers.update(HEADERS)
_state = {"last": 0.0, "blocked": None, "requests": 0}


class Blocked(Exception):
    """Finn svarte 403/429. Ingen flere forespørsler i denne kjøringen."""


class FetchError(Exception):
    """Siden kunne ikke hentes eller tolkes."""


class TimeUp(Exception):
    """Tidsbudsjettet er brukt opp."""


def request_count() -> int:
    return _state["requests"]


def _wait() -> None:
    pause = MIN_DELAY + random.uniform(0, MIN_DELAY * 0.5)
    left = _state["last"] + pause - time.monotonic()
    if left > 0:
        time.sleep(left)


def _get(url: str, params=None, accept="application/json"):
    path = urlsplit(url).path
    if not (path == SEARCH_PATH or re.fullmatch(re.escape(ITEM_PATH) + r"\d+", path)) or "sort" in (params or {}):
        raise ValueError(f"Ikke en tillatt side: {url}")
    err = ""
    for forsok in range(3):
        if _state["blocked"]:
            raise Blocked(_state["blocked"])
        if forsok:
            time.sleep(10 * forsok)
        _wait()
        try:
            r = _session.get(url, params=params, timeout=40, headers={"Accept": accept})
        except requests.RequestException as e:
            err = type(e).__name__
            continue
        finally:
            _state["last"] = time.monotonic()
            _state["requests"] += 1
        if r.status_code in (403, 429):
            _state["blocked"] = f"HTTP {r.status_code}"
            raise Blocked(_state["blocked"])
        if r.status_code == 200:
            r.encoding = "utf-8"
            return r
        if r.status_code in (404, 410):
            return None
        err = f"HTTP {r.status_code}"
    raise FetchError(err or "ukjent feil")


# ---------- Søk ----------

def search(params: dict, page: int = 1) -> dict:
    p = dict(params)
    if page > 1:
        p["page"] = page
        p["include_filters"] = "false"
    r = _get(BASE + SEARCH_PATH, p)
    try:
        res = r.json()
        res["metadata"]["result_size"]["match_count"]
        return res
    except (AttributeError, KeyError, TypeError, ValueError) as e:
        raise FetchError("uventet innhold i søket") from e


def hits(res: dict) -> int:
    return int(res["metadata"]["result_size"]["match_count"] or 0)


def filter_items(res: dict, name: str) -> list[tuple[str, int]]:
    for f in res.get("filters") or []:
        if f.get("name") == name:
            return [(i["value"], i.get("hits") or 0) for i in f.get("filter_items") or []]
    return []


def crawl(fylke: str, deadline: float | None = None, _search=None) -> tuple[dict[str, dict], int]:
    """Alle biler i et fylke, og antallet Finn selv oppgir."""
    sok = _search or search
    docs: dict[str, dict] = {}

    def hent(params, page=1):
        if deadline and time.time() > deadline:
            raise TimeUp
        return sok(params, page)

    def sider(params, first):
        last = int((first["metadata"].get("paging") or {}).get("last") or 1)
        res = first
        for p in range(1, min(last, 50) + 1):
            if p > 1:
                res = hent(params, p)
            for d in res.get("docs") or []:
                if d.get("type") == "motor" and d.get("id"):
                    docs[str(d["id"])] = d

    def del_pris(params, res):
        if hits(res) <= CAP:
            return sider(params, res)
        lo, hi = int(params.get("price_from") or 0), int(params.get("price_to") or TOPP)
        if hi - lo < 1000:
            return sider(params, res)  # tusenvis av biler til samme pris finnes ikke
        mid = (lo + hi) // 2 if hi < TOPP else max(lo * 2, 300_000)
        for a, b in ((lo, mid), (mid + 1, hi)):
            sub = {**params, "price_from": a, "price_to": b}
            r = hent(sub)
            if hits(r):
                del_pris(sub, r)

    base = {**GRUNNSOK, "location": FYLKER[fylke]}
    first = hent(base)
    total = hits(first)
    deler = [(v, n) for v, n in filter_items(first, "fuel") if n]
    if total <= CAP:
        sider(base, first)
    elif sum(n for _, n in deler) >= total:
        for v, _ in deler:
            sub = {**base, "fuel": v}
            del_pris(sub, hent(sub))
    else:  # noen biler mangler drivstoff, da er pris den eneste delingen som får med alle
        del_pris(base, first)
    return docs, total


# ---------- Annonsesiden ----------

_DTDD = re.compile(r"<dt[^>]*>(.*?)</dt>\s*<dd[^>]*>(.*?)</dd>", re.S)
_TAG = re.compile(r"<[^>]+>")
_HJUL = {"firehjulsdrift": "4", "forhjulsdrift": "F", "bakhjulsdrift": "R"}


def _txt(s: str) -> str:
    return re.sub(r"\s+", " ", htmllib.unescape(_TAG.sub(" ", s))).strip()


def _num(s):
    m = re.search(r"\d[\d\s\u00a0\u202f.]*", s or "")
    return int(re.sub(r"\D", "", m.group(0))) if m else None


def _dato(s):
    m = re.search(r"(\d{2})\.(\d{2})\.(\d{4})", s or "")
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else None


def parse_item(h: str) -> dict | None:
    """Fakta fra annonsesiden. Annonseteksten følger med som `desc`, og skal bare leses, aldri lagres."""
    spec = {}
    for k, v in _DTDD.findall(h):
        k, v = _txt(k), _txt(v)
        if k and v and len(k) < 40:
            spec.setdefault(k, v)
    if not spec:
        return None
    out = {
        "hk": _num(spec.get("Effekt")), "kg": _num(spec.get("Vekt")), "color": spec.get("Farge"), "seats": _num(spec.get("Seter")),
        "doors": _num(spec.get("Dører")), "trailer": _num(spec.get("Maksimal tilhengervekt")), "boot": _num(spec.get("Størrelse på bagasjerom")),
        "kwh": _num(spec.get("Batterikapasitet")), "omreg": _num(spec.get("Omregistrering")), "cls": spec.get("Avgiftsklasse"),
        "country": spec.get("Bilen står i"), "eu": _dato(spec.get("Neste frist for EU-kontroll")), "reg1": _dato(spec.get("1. gang registrert")),
        "body": spec.get("Karosseri"), "wd": _HJUL.get((spec.get("Hjuldrift") or "").lower()), "form": spec.get("Salgsform"),
    }
    i = h.find(">Utstyr<")
    if i > 0:
        seg = h[i:i + 20000]
        j = seg.find("</section>")
        out["equip"] = [x for x in (_txt(x) for x in re.findall(r"<li[^>]*>(.*?)</li>", seg[:j if j > 0 else 8000], re.S)) if x and len(x) < 60]
    m = re.search(r">Beskrivelse</h\d>", h)
    if m:
        seg = h[m.end():m.end() + 15000]
        j = seg.find(">Utstyr<")
        out["desc"] = _txt(seg[:j if j > 0 else 6000])
    return {k: v for k, v in out.items() if v not in (None, "", [])}


def item(finnkode: str) -> dict | None:
    r = _get(f"{BASE}{ITEM_PATH}{finnkode}", accept="text/html")
    return parse_item(r.text) if r is not None else None
