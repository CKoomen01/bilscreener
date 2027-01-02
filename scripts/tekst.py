"""Leser annonseteksten etter faste ord. Selve teksten lagres aldri."""
from __future__ import annotations

import json
import re
from pathlib import Path

UTSTYR = set(json.loads((Path(__file__).parent / "utstyr.json").read_text(encoding="utf-8"))) if (Path(__file__).parent / "utstyr.json").exists() else set()

_SKADE = [re.compile(p) for p in (
    r"\bselges\b[^.!]{0,40}\b(?:som|til) (?:en |hel |komplett )?(?:delebil|deler\b)",
    r"\brep(?:a|e)?r?a?sjons? ?-?objekt|\brep\.? ?-?objekt|\brepobjekt|\bprosjektbil\b|\bprosjekt ?/ ?delebil",
    r"(?:grunnet|pga\.?|på grunn av|har|fått|hatt) (?:\w+ )?motorhavari|\bmotor(?:en)? (?:er |har )?(?:havarert|røket|ødelagt|tatt kvelden)",
    r"\bdefekt (?:motor|gir|girkasse|automatgir|hovedbatteri|batteripakke|clutch|turbo|registerreim)\b",
    r"\b(?:girkassen?|motoren|turboen?|clutchen?|registerreima?|toppakningen?|hovedbatteriet) (?:er )?(?:defekt|røket|ødelagt|røk)\b",
    r"\btrenger (?:ny|nytt|å bytte) (?:motor|girkasse|turbo|hovedbatteri|batteripakke|clutch)\b",
    r"\b(?:bilen |den )?starter ikke\b|\bvil ikke starte\b|\bikke kjørbar\b|\bmå (?:evt\.? |eventuelt )?hentes (?:på|med|ved) (?:henger|bilhenger|tilhenger|biltransport|bilberger)",
    r"\bskadebil\b|\bselges (?:med skade|skadet)\b|\b(?:front|side|kollisjons|vann|brann)skadet\b|\ber kondemnert\b|\bkondemnert bil\b",
)]
# Faste vilkår hos forhandlere: «garanti på alle biler, bortsett fra rep.objekt». Det sier ikke noe om bilen i annonsen.
_VILKAAR = re.compile(r"(?:bortsett fr|unntatt|unntak av|med unntak|gjelder ikke|billigbiler som|biler som|biler vi)[^.!]{0,50}$")
SKADEREGEL = 2  # økes når regelen endres, så merkede annonser leses på nytt
_LEASING = re.compile(r"overta(?:s|kelse|gelse)?\b.{0,30}\bleas|\bleas\w*.{0,25}\bovertas\b|\bleasingovertak|\bshuttle leasing|\bleasing\b[^.]{0,15}\beks\.? ?mva")
_NEKTET = r"(?<!ingen )(?<!uten )(?<!ikke )(?<!null )"
_ORD = {
    "rust": re.compile(_NEKTET + r"\brust(?!fri|beskyt|behandl|vern|garanti)\w*"),
    "varsellampe": re.compile(_NEKTET + r"\b(?:varsellampe|motorlampe|feilkode|feilmelding)\w*"),
    "oljeforbruk": re.compile(r"\bbruker (?:litt |noe |en del )?olje\b|\b(?:høyt|noe) oljeforbruk"),
    "selges som den er": re.compile(r"\bselges (?:\w+ ){0,3}?(?:som|slik) den (?:er|står|fremstår)"),
    "tilstandsrapport": re.compile(r"\btilstandsrapport|\bnaf[- ]test|\btestrapport"),
    "service fulgt": re.compile(r"\b(?:full|komplett) servicehistorikk|\bservice(?:r)? (?:er )?fulgt|\balle servicer"),
    "registerreim byttet": re.compile(r"\b(?:ny|byttet|skiftet) (?:register|reg\.?)reim|\b(?:register|reg\.?)reim\w* (?:er |ble )?(?:byttet|skiftet|ny)"),
    "batteritest": re.compile(r"\bbatteri(?:test|sertifikat|helse)|\bsoh\b|\baviloo"),
}
_TALL = {"en": 1, "én": 1, "to": 2, "tre": 3, "fire": 4, "fem": 5}


def skade_ord(t: str) -> bool:
    t = (t or "").lower()
    return any(not _VILKAAR.search(t[max(0, m.start() - 90):m.start()]) for p in _SKADE for m in p.finditer(t))


def leasing_ord(t: str) -> bool:
    return bool(_LEASING.search((t or "").lower()))


def les(rå: dict) -> dict:
    """Fakta som kan lagres, ut av en lest annonseside."""
    d = {k: v for k, v in rå.items() if k in ("hk", "kg", "color", "seats", "doors", "trailer", "boot", "kwh", "omreg", "cls", "country", "eu", "reg1", "owners") and v not in (None, "")}
    desc = (rå.get("desc") or "").lower()
    eq = [x for x in dict.fromkeys(rå.get("equip") or []) if x in UTSTYR]
    if eq:
        d["eq"] = eq
    ord_ = [navn for navn, p in _ORD.items() if p.search(desc)]
    if ord_:
        d["ord"] = ord_
    m = re.search(r"\b(\d{1,2}|en|én|to|tre|fire|fem) (?:tidligere )?eiere?\b", desc)
    if m and "owners" not in d:
        n = _TALL.get(m.group(1)) or int(m.group(1)) if not m.group(1) in _TALL else _TALL[m.group(1)]
        if 0 < n < 15:
            d["owners"] = n
    if rå.get("form") == "Leasing" or leasing_ord(desc):
        d["ex"] = "leasing"
    elif skade_ord(desc):
        d["ex"] = "skade"
        d["regel"] = SKADEREGEL
    return d
