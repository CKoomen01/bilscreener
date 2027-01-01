"""Sender høyst én samlet e-post per dag: nye treff og priskutt i søket ditt, og endringer i lagrede biler.

Loggen i Actions er offentlig, og det er grenen «data» også:
- Skriv bare antall til loggen, aldri søket, id-er eller e-postadresser.
- Søket (SOK) og de lagrede bilene (LAGREDE) ligger bare som hemmeligheter på GitHub.
- Tilstanden i mail.json er datoer, og nøklede fingeravtrykk av de lagrede bilene.
"""
import argparse
import gzip
import hashlib
import hmac
import html
import json
import math
import os
import smtplib
import ssl
import sys
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path

SITE = "https://ckoomen01.github.io/bilscreener/"
MAKS = 15  # biler i hele e-posten
MAKS_ALDER = 7  # en annonse som er eldre enn dette når vi ser den første gang, er ikke ny
EPOKE = date(2020, 1, 1)
# Samme rekkefølge som i scripts/finn.py. Står her også, så meldingen om feil kan sendes uten andre pakker.
FYLKER = ["Rogaland", "Agder", "Vestland", "Oslo", "Akershus", "Østfold", "Buskerud", "Vestfold", "Telemark", "Innlandet"]

# Det samme står i src/lib/logic.js. tests/felles_fasit.json prøves mot begge.
FUELS = {"el": ["E"], "bensin": ["B"], "diesel": ["D"], "hybrid": ["HB", "HD"], "ladbar": ["PB", "PD"]}
PLACES = {"stavanger": (58.97, 5.733), "haugesund": (59.413, 5.268), "bergen": (60.391, 5.322), "kristiansand": (58.146, 7.996),
          "skien": (59.21, 9.61), "tonsberg": (59.267, 10.408), "drammen": (59.744, 10.205), "oslo": (59.913, 10.752),
          "fredrikstad": (59.218, 10.93), "hamar": (60.795, 11.068), "lillehammer": (61.115, 10.466)}
LISTER = ("fy", "mk", "md", "fu", "bo")
TALL = ("minP", "maxP", "minY", "maxY", "maxKm", "maxDist")
TEKSTER = ("g", "sg", "from", "level", "q")
DRIVSTOFF = {"E": "Elektrisk", "B": "Bensin", "D": "Diesel", "HB": "Hybrid bensin", "HD": "Hybrid diesel", "PB": "Ladbar bensin",
             "PD": "Ladbar diesel", "H2": "Hydrogen"}


# ---------- Hjelpere ----------

def i_dag():
    """Dagens dato i norsk tid."""
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo("Europe/Oslo")).date().isoformat()
    except Exception:  # Windows uten tidssonedata
        return datetime.now(timezone(timedelta(hours=1))).date().isoformat()


def les(sti, standard):
    try:
        return json.loads(Path(sti).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return standard


def les_tilstand(sti):
    """Manglende fil gir tom tilstand. En ødelagt fil stopper kjøringen, så den ikke blir overskrevet."""
    sti = Path(sti)
    if not sti.exists():
        return {}
    data = json.loads(sti.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("mail.json har feil format")
    return data


def skriv(sti, data):
    sti = Path(sti)
    sti.parent.mkdir(parents=True, exist_ok=True)
    tmp = sti.with_name(sti.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    os.replace(tmp, sti)


def er_tall(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def tall(v):
    return f"{round(v):,}".replace(",", "\u00a0")


def kr(v):
    return f"{tall(v)} kr" if er_tall(v) else "ukjent pris"


def prosent(v):
    return f"{abs(v) * 100:.0f} %"


def norsk_dato(iso):
    try:
        d = date.fromisoformat(str(iso)[:10])
        return f"{d.day}.{d.month}.{d.year}"
    except ValueError:
        return "ukjent dato"


def antall(n, en, flere):
    return f"{n} {en if n == 1 else flere}"


def pluss(dag, n):
    return (date.fromisoformat(dag) + timedelta(days=n)).isoformat()


def dag_fra(n):
    return None if n is None else (EPOKE + timedelta(days=n)).isoformat()


def alt_hentet(meta, dag):
    """Samme regel som i update.yml: da gjør ikke det andre forsøket noe."""
    return meta.get("lastOk") == dag and not meta.get("failed")


def les_lagrede(tekst):
    """Godtar en JSON-liste med id-er, eller {"ids": [...]}."""
    if not (tekst or "").strip():
        return []
    try:
        data = json.loads(tekst)
        if isinstance(data, dict):
            data = data.get("ids")
        if not isinstance(data, list):
            raise ValueError
    except ValueError:
        print("LAGREDE har feil format og blir ikke brukt.")
        return []
    return list(dict.fromkeys(str(x).strip() for x in data if isinstance(x, (str, int)) and str(x).strip().isdigit()))


def lag_nokkel(passord):
    return hashlib.pbkdf2_hmac("sha256", (passord or "").encode(), b"bilscreener-lagrede", 200_000)


def avtrykk(nokkel, *deler):
    return hmac.new(nokkel, json.dumps(deler).encode(), hashlib.sha256).hexdigest()[:32]


# ---------- Biler og søk ----------

def les_biler(tabell, logg):
    """Radene fra cars.json eller gone.json som oppslag, med datoen bilen først ble sett."""
    if not tabell:
        return []
    cols, ordbok, ut = tabell["cols"], tabell["dict"], []
    for rad in tabell["rows"]:
        c = dict(zip(cols, rad + [None] * (len(cols) - len(rad))))
        for k in ordbok:
            c[k] = None if c.get(k) is None else ordbok[k][c[k]]
        c["id"] = str(c["id"])
        c["fy"] = FYLKER[c["fy"]]
        c["pub"] = dag_fra(c.get("pub"))
        c["pr"] = [[dag_fra(a), b] for a, b in c.get("pr") or []]
        c["gd"] = dag_fra(c.get("gd"))
        c["first"] = (logg.get(c["id"]) or {}).get("first") or c["pub"]
        ut.append(c)
    return ut


def les_sok(tekst):
    """Søket fra siden. None når det mangler eller ikke kan brukes, så en feil aldri gir e-post om alle bilene."""
    if not (tekst or "").strip():
        return None
    try:
        f = json.loads(tekst)
        ok = (isinstance(f, dict)
              and all(isinstance(f.get(k, []), list) and all(isinstance(x, str) for x in f.get(k, [])) for k in LISTER)
              and all(er_tall(f.get(k, 0)) for k in TALL) and all(isinstance(f.get(k, ""), str) for k in TEKSTER)
              and isinstance(f.get("awd", False), bool) and set(f) <= {*LISTER, *TALL, *TEKSTER, "awd"}
              and all(x in FYLKER for x in f.get("fy", [])) and all(x in FUELS for x in f.get("fu", []))
              and f.get("from", "") in ("", *PLACES) and f.get("level", "") in ("", "billig", "normal", "dyr")
              and f.get("g", "") in ("", "A", "M") and f.get("sg", "") in ("", "P", "F"))
    except ValueError:
        ok = False
    if not ok:
        print("SOK har feil format og blir ikke brukt. Kopier koden fra siden på nytt.")
        return None
    if not any(f.values()):
        print("SOK er tomt. Velg minst ett filter på siden.")
        return None
    return f


def km_mellom(la1, lo1, la2, lo2):
    r = math.pi / 180
    a = math.sin((la2 - la1) * r / 2) ** 2 + math.cos(la1 * r) * math.cos(la2 * r) * math.sin((lo2 - lo1) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(a))


def passer(c, f):
    """Samme regel som matches() i src/lib/logic.js. En ukjent verdi passer aldri et valg om den verdien."""
    for k, v in (("fy", c.get("fy")), ("mk", c.get("mk")), ("md", f"{c.get('mk')}|{c.get('md')}"), ("bo", c.get("bo"))):
        if f.get(k) and v not in f[k]:
            return False
    if f.get("fu") and not any(c.get("fu") in FUELS[k] for k in f["fu"]):
        return False
    if (f.get("g") and c.get("g") != f["g"]) or (f.get("awd") and c.get("wd") != "4"):
        return False
    if f.get("sg") and (f["sg"] == "P") != (c.get("sg") == "P"):
        return False
    for felt, lav, hoy in (("p", "minP", "maxP"), ("y", "minY", "maxY"), ("km", None, "maxKm")):
        v = c.get(felt)
        if (lav and f.get(lav) and not (v is not None and v >= f[lav])) or (f.get(hoy) and not (v is not None and v <= f[hoy])):
            return False
    if f.get("level") and c.get("lvl") != f["level"]:
        return False
    if f.get("maxDist") and f.get("from"):
        if c.get("la") is None or c.get("lo") is None or km_mellom(*PLACES[f["from"]], c["la"], c["lo"]) > f["maxDist"]:
            return False
    tekst = f"{c.get('mk')} {c.get('md') or ''} {c.get('loc') or ''} {c.get('org') or ''}".lower()
    return all(w in tekst for w in (f.get("q") or "").lower().split())


# ---------- Hva er nytt siden sist ----------

def pris_for(c, dag):
    """Prisen slik den var etter innhentingen `dag`. None når bilen ikke var sett da."""
    if (c.get("first") or "") > dag:
        return None
    priser = [p for d, p in c["pr"] if d <= dag]
    return priser[-1] if priser else (c["pr"][0][1] if c["pr"] else c["p"])


def finn_endringer(biler, borte, meta, tilstand, sok, lagrede, nokkel, dag):
    """Returnerer (innhold, ny tilstand). Endrer ikke `tilstand`."""
    til = tilstand.get("til")
    lagret_sett, nye, kutt = set(lagrede), [], []
    if sok and til:
        for c in biler:
            if c.get("miss") or not passer(c, sok):
                continue
            if c["first"] > til:
                if c["pub"] >= pluss(c["first"], -MAKS_ALDER):
                    nye.append(c)
            elif c["id"] not in lagret_sett:
                foer = pris_for(c, til)
                if foer and c["p"] < foer:
                    kutt.append((c, foer))

    # Lagrede biler: [fingeravtrykk av status, fingeravtrykk av pris]
    gamle, lagret_ny, lagret_endret = tilstand.get("saved") or {}, {}, []
    aktive, avsluttet = {c["id"]: c for c in biler}, {c["id"]: c for c in borte}
    for hid in lagrede:
        k = avtrykk(nokkel, "id", hid)
        c = aktive.get(hid) or avsluttet.get(hid)
        if not c:
            if k in gamle:
                lagret_ny[k] = gamle[k]
            continue
        er_aktiv = hid in aktive
        spor = [avtrykk(nokkel, hid, "status", er_aktiv), avtrykk(nokkel, hid, "pris", c["p"])]
        lagret_ny[k] = spor
        for_ = gamle.get(k)
        if not for_ or for_ == spor:
            continue
        if for_[0] != spor[0]:
            hva = "Til salgs igjen" if er_aktiv else "Annonsen er borte. Det betyr ikke alltid at bilen er solgt"
        else:
            hva = "Ny pris"
        lagret_endret.append((c, hva, er_aktiv))

    feilet, foer = bool(meta.get("stale") or meta.get("failed")), bool(tilstand.get("failed"))
    innhold = {
        "nye": sorted(nye, key=lambda c: (avvik(c) is None, avvik(c) or 0, c["p"])),
        "kutt": sorted(kutt, key=lambda x: x[0]["p"] / x[1]),
        "lagrede": lagret_endret,
        "feil": feilet and not foer, "ordnet": foer and not feilet,
        "hva": [str(x) for x in meta["failed"]] if isinstance(meta.get("failed"), list) else [],
        "lastOk": meta.get("lastOk"),
    }
    ny = {"v": 2, "saved": lagret_ny, "failed": feilet, **({"til": dag} if sok else {})}
    if tilstand.get("sent"):
        ny["sent"] = tilstand["sent"]
    return innhold, ny


def har_innhold(i):
    return bool(i["nye"] or i["kutt"] or i["lagrede"] or i["feil"] or i["ordnet"])


# ---------- Tekst og HTML ----------

def avvik(c):
    """Avvik fra lignende biler. None når bilen ikke er vurdert, eller prisen er mistenkelig lav."""
    return c["diff"] / 1000 if c.get("lvl") and er_tall(c.get("diff")) else None


def nivaa(c):
    n = c.get("n") or 0
    grunnlag = antall(n, "lignende bil", "lignende biler")
    if c.get("ex"):
        navn = {"auksjon": "Auksjon", "nybil": "Ny bil", "leasing": "Leasing", "skade": "Skade eller deler"}.get(c["ex"], "Annet")
        return f"{navn}, ikke sammenlignet"
    if c.get("sus"):
        return f"Uvanlig lav pris, mer enn halvparten under {grunnlag}. Kan være feil, skjult skade eller svindel"
    navn, d = {"billig": "Billig", "normal": "Normal", "dyr": "Dyr"}.get(c.get("lvl")), avvik(c)
    if not navn or d is None:
        return f"For få å sammenligne med ({grunnlag})"
    if round(abs(d) * 100) == 0:
        return f"{navn}: likt med medianen for {grunnlag}"
    return f"{navn}: {prosent(d)} {'under' if d < 0 else 'over'} medianen for {grunnlag}"


def linjer(c, ekstra=None):
    fakta = [c.get("y"), f"{tall(c['km'])} km" if er_tall(c.get("km")) else None, DRIVSTOFF.get(c.get("fu")),
             {"A": "Automat", "M": "Manuell"}.get(c.get("g")), {"4": "Firehjulsdrift"}.get(c.get("wd"))]
    sted = ", ".join(dict.fromkeys(x for x in (c.get("loc"), c.get("fy")) if x))
    return ([ekstra] if ekstra else []) + [" · ".join(str(f) for f in fakta if f), f"{kr(c['p'])} · {sted}", nivaa(c)]


def prisendring(gammel, ny):
    d = (ny - gammel) / gammel if gammel else 0
    return f"{kr(gammel)} → {kr(ny)} ({'−' if d < 0 else '+'}{abs(d) * 100:.1f} %)".replace(".", ",")


def lagret_tekst(c, hva, er_aktiv):
    if hva == "Ny pris" and len(c["pr"]) >= 2:
        return f"Ny pris: {prisendring(c['pr'][-2][1], c['pr'][-1][1])}"
    return f"{hva}. {'Pris' if er_aktiv else 'Siste annonsepris'} {kr(c['p'])}"


def seksjoner(i):
    """[(overskrift, [(navn, url, linjer)], antall utelatt)]. Høyst MAKS biler til sammen."""
    grupper = [
        ("Lagrede biler", [(c, lagret_tekst(c, hva, a)) for c, hva, a in i["lagrede"]]),
        ("Nye treff", [(c, f"Lagt ut {norsk_dato(c['pub'])}") for c in i["nye"]]),
        ("Satt ned i pris", [(c, prisendring(g, c["p"])) for c, g in i["kutt"]]),
    ]
    # Lagrede går foran. Resten deles, så mange nye treff ikke skyver ut alle priskuttene.
    plass = [min(len(grupper[0][1]), MAKS), 0, 0]
    igjen = MAKS - plass[0]
    plass[2] = min(len(grupper[2][1]), max(igjen // 3, igjen - len(grupper[1][1])))
    plass[1] = min(len(grupper[1][1]), igjen - plass[2])
    ut = []
    for (tittel, rader), n in zip(grupper, plass):
        if rader:
            vis = [(f"{c['mk']} {c.get('md') or ''}".strip(), f"https://www.finn.no/mobility/item/{c['id']}", linjer(c, t)) for c, t in rader[:n]]
            ut.append((f"{tittel} ({len(rader)})", vis, len(rader) - n))
    return ut


def varsler(i):
    ut = []
    if i["feil"]:
        sist = f"Siste dag med fullstendig innhenting var {norsk_dato(i['lastOk'])}. " if i.get("lastOk") else ""
        hva = f" for: {', '.join(i['hva'])}" if i.get("hva") else ""
        ut.append(f"Dagens innhenting fra Finn feilet{hva}. {sist}Du får beskjed når den virker igjen.")
    if i["ordnet"]:
        ut.append("Innhentingen fra Finn virker igjen.")
    return ut


def emne(i, test=False):
    deler = []
    if i["lagrede"]:
        deler.append(antall(len(i["lagrede"]), "endring i lagrede", "endringer i lagrede"))
    if i["nye"]:
        deler.append(antall(len(i["nye"]), "nytt treff", "nye treff"))
    if i["kutt"]:
        deler.append(f"{len(i['kutt'])} satt ned i pris")
    if i["feil"]:
        deler.append("innhentingen feilet")
    if i["ordnet"]:
        deler.append("innhentingen virker igjen")
    return ("[TEST] " if test else "") + "Bilscreener: " + (", ".join(deler) or "ingen endringer")


def lag_html(i, innledning=None):
    e = lambda v: html.escape(str(v), quote=True)
    b = ['<!doctype html><html lang="nb"><head><meta charset="utf-8">'
         '<meta name="viewport" content="width=device-width,initial-scale=1">'
         '<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">'
         '<title>Bilscreener Sør-Norge</title></head>'
         '<body style="margin:0;padding:16px;font-family:Arial,sans-serif;font-size:15px;line-height:1.5">'
         '<div style="max-width:600px;margin:0 auto">']
    for t in ([innledning] if innledning else []) + varsler(i):
        b.append(f'<p style="margin:0 0 16px">{e(t)}</p>')
    for tittel, rader, rest in seksjoner(i):
        b.append(f'<h2 style="font-size:18px;margin:24px 0 8px">{e(tittel)}</h2>')
        for navn, url, tekst in rader:
            b.append('<div style="padding:10px 0;border-top:1px solid #8c8c8c">'
                     f'<a href="{e(url)}" style="font-weight:bold">{e(navn)}</a><br>'
                     + "<br>".join(e(t) for t in tekst) + "</div>")
        if rest:
            b.append(f'<p style="margin:8px 0">og {rest} til</p>')
    if not innledning and not har_innhold(i):
        b.append("<p>Ingen endringer.</p>")
    b.append('<p style="margin:24px 0 0;font-size:13px">Prisene er annonsepriser, ikke salgspriser. '
             'Sjekk eier, pant og tilstand før du betaler noe.<br>'
             f'<a href="{SITE}">Åpne Bilscreener Sør-Norge</a></p></div></body></html>')
    return "".join(b)


def lag_tekst(i, innledning=None):
    ut = ([innledning] if innledning else []) + varsler(i)
    for tittel, rader, rest in seksjoner(i):
        ut.append(tittel.upper())
        ut += ["\n".join([navn, *tekst, url]) for navn, url, tekst in rader]
        if rest:
            ut.append(f"og {rest} til")
    return "\n\n".join(ut + [SITE])


# ---------- Sending ----------

def hemmeligheter():
    bruker = os.environ.get("GMAIL_USER", "").strip()
    passord = "".join(os.environ.get("GMAIL_APP_PASSWORD", "").split())
    til = os.environ.get("ALERT_TO", "").strip()
    return (bruker, passord, til) if bruker and passord and til else None


def send(hem, tittel, tekst, html_):
    """True når Gmail har tatt imot e-posten. Feilteksten kan inneholde adresser, så bare typen skrives ut."""
    bruker, passord, til = hem
    try:
        m = EmailMessage()
        m["Subject"], m["From"], m["To"] = tittel, bruker, til
        m.set_content(tekst)
        m.add_alternative(html_, subtype="html")
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=30, context=ssl.create_default_context()) as s:
            s.login(bruker, passord)
            s.send_message(m)
        return True
    except Exception as feil:
        print(f"E-posten ble ikke sendt ({type(feil).__name__}).")
        return False


TOMT = {"nye": [], "kutt": [], "lagrede": [], "feil": False, "ordnet": False, "lastOk": None}


def main(argv=None):
    p = argparse.ArgumentParser(description="Daglig e-post fra Bilscreener Sør-Norge")
    p.add_argument("--data", default="public/data")
    p.add_argument("--cache", default="cache/state")
    p.add_argument("--test", action="store_true", help="send en [TEST]-e-post uten å endre tilstanden")
    p.add_argument("--dry-run", metavar="FIL", help="skriv HTML til FIL, ikke send noe")
    p.add_argument("--nytt-forsok-senere", action="store_true",
                   help="vent med alt hvis innhentingen feilet, fordi den prøves igjen senere i dag")
    p.add_argument("--jobb-feilet", metavar="URL", help="send en kort melding om at kjøringen stoppet")
    a = p.parse_args(argv)

    hem = hemmeligheter()
    if not hem and not a.dry_run:
        print("E-post er ikke satt opp (GMAIL_USER, GMAIL_APP_PASSWORD og ALERT_TO). Hopper over.")
        return 0

    if a.jobb_feilet:
        melding = f"Dagens kjøring stoppet med feil. Siden viser siste data som ble publisert. Logg: {a.jobb_feilet}"
        tittel, tekst, html_ = "Bilscreener: kjøringen feilet", lag_tekst(TOMT, melding), lag_html(TOMT, melding)
        if a.dry_run:
            Path(a.dry_run).write_text(html_, encoding="utf-8")
            return 0
        ok = send(hem, tittel, tekst, html_)
        if ok:
            print("Feilmelding sendt.")
        return 0 if ok else 1

    data, cache = Path(a.data), Path(a.cache)
    meta = les(data / "meta.json", {"failed": True})
    try:
        logg = json.loads(gzip.decompress((cache / "log.json.gz").read_bytes()))
    except (OSError, ValueError):
        logg = {}
    biler, borte = (les_biler(les(data / f"{navn}.json", None), logg) for navn in ("cars", "gone"))
    sok = les_sok(os.environ.get("SOK"))

    if a.test:
        utvalg = [c for c in biler if c.get("lvl") and (not sok or passer(c, sok))]
        innhold = {**TOMT, "nye": sorted(utvalg, key=lambda c: c["pub"], reverse=True)[:3]}
        innledning = "Dette er en test. Bilene under er eksempler fra dagens data" + (" som passer søket ditt." if sok else ". SOK er ikke lagt inn ennå.")
        tittel = "[TEST] Bilscreener Sør-Norge"
    else:
        sti = cache / "mail.json"
        try:
            tilstand = les_tilstand(sti)
        except (OSError, ValueError):
            print("mail.json kan ikke leses. Sender ingenting og lar filen være.")
            return 1
        dag = i_dag()
        if a.nytt_forsok_senere and not alt_hentet(meta, dag):
            print("Innhentingen feilet og prøves igjen senere i dag. Ingen e-post nå.")
            return 0
        if tilstand.get("sent") == dag and not a.dry_run:
            print("Dagens e-post er allerede sendt. Nye endringer kommer i morgen.")
            return 0
        if not sok:
            print("SOK er ikke i bruk. Ingen e-post om nye treff.")
        lagrede = les_lagrede(os.environ.get("LAGREDE"))
        nokkel = lag_nokkel(hem[1] if hem else "")
        innhold, ny = finn_endringer(biler, borte, meta, tilstand, sok, lagrede, nokkel, dag)
        innledning, tittel = None, emne(innhold)

    html_ = lag_html(innhold, innledning)
    if a.dry_run:
        Path(a.dry_run).write_text(html_, encoding="utf-8")
        print(f"Skrev forhåndsvisning. Nye: {len(innhold['nye'])}, satt ned: {len(innhold['kutt'])}.")
        return 0

    if a.test:
        ok = send(hem, tittel, lag_tekst(innhold, innledning), html_)
        if ok:
            print("Test-e-post sendt.")
        return 0 if ok else 1

    if har_innhold(innhold):
        if not send(hem, tittel, lag_tekst(innhold), html_):
            return 1
        ny["sent"] = dag
        print(f"E-post sendt. Nye: {len(innhold['nye'])}, satt ned: {len(innhold['kutt'])}.")
    else:
        print("Ingenting å melde.")
    skriv(sti, ny)
    return 0


if __name__ == "__main__":
    sys.exit(main())
