"""Tester for innhenting, logg, prisnivå og utdata. Gjør aldri ekte kall til Finn."""
import contextlib
import io
import json
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROT / "scripts"))
import fetch_data as fd  # noqa: E402
import finn  # noqa: E402
import tekst  # noqa: E402
import uke  # noqa: E402
import vurdering  # noqa: E402

FASIT = json.loads((ROT / "tests/felles_fasit.json").read_text(encoding="utf-8"))
D1, D2, D3, D4 = "2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13"
VIN, REG = "TMBZZZ1Z2J1234567", "EK12345"


def doc(i, p=200_000, **k):
    return {"id": i, "type": "motor", "make": "Skoda", "model": "Octavia", "year": 2018, "mileage": 90_000, "price": {"amount": p}, "fuel": "Diesel",
            "transmission": "Automat", "location": "Arendal", "coordinates": {"lat": 58.461234, "lon": 8.771234}, "dealer_segment": "Privat",
            "organisation_name": None, "timestamp": 1_799_500_000_000, "image": {"path": f"item/{i}/abc"}, "sales_form": 1,
            "heading": "HEMMELIG TITTEL", "regno": None, "chassis_number": None, **k}


def funn(*docs, fylke="Agder"):
    return {str(d["id"]): (fylke, d) for d in docs}


class Nivaa(unittest.TestCase):
    def test_samme_fasit_som_nettsiden(self):
        biler = [dict(c) for c in FASIT["nivaa"]["biler"]]
        vurdering.sett_nivaa(biler)
        for c in biler:
            if c["id"] in FASIT["nivaa"]["fasit"]:
                lvl, med, n = FASIT["nivaa"]["fasit"][c["id"]]
                with self.subTest(c["id"]):
                    self.assertEqual((c["level"]["lvl"], c["level"].get("med"), c["level"]["n"]), (lvl, med, n))
        self.assertTrue(next(c for c in biler if c["id"] == "7")["level"]["sus"])

    def test_grensen_er_atte_prosent(self):
        for p, lvl in ((92_000, "billig"), (92_100, "normal"), (107_900, "normal"), (108_000, "dyr")):
            b = [{"id": str(i), "mk": "A", "md": "B", "y": 2018, "km": 1000, "fu": "B", "g": "M", "p": 100_000} for i in range(5)]
            b.append({**b[0], "id": "x", "p": p})
            vurdering.sett_nivaa(b)
            self.assertEqual(b[-1]["level"]["lvl"], lvl, p)

    def test_fire_lignende_er_for_faa(self):
        b = [{"id": str(i), "mk": "A", "md": "B", "y": 2018, "km": 1000, "fu": "B", "g": "M", "p": 100_000} for i in range(5)]
        vurdering.sett_nivaa(b)
        self.assertEqual(b[0]["level"], {"lvl": None, "n": 4})


class Logg(unittest.TestCase):
    def test_fakta_uten_tittel_og_kjennemerker(self):
        logg = {}
        fd.oppdater(logg, funn(doc(1, regno=REG, chassis_number=VIN)), {"Agder"}, D1, "nokkel")
        rå = json.dumps(logg, ensure_ascii=False)
        for x in ("HEMMELIG", REG, VIN):
            self.assertNotIn(x, rå)
        self.assertEqual((logg["1"]["la"], logg["1"]["lo"]), (58.46, 8.77), "private plasseres omtrentlig")

    def test_firmanavn_uten_kontaktinfo(self):
        for inn, ut in (("Bil AS post@bil.no 41 51 37 14", "Bil AS"), ("post@bil.no 41513714", None), ("Bil 2000 AS", "Bil 2000 AS"), (None, None)):
            self.assertEqual(fd.firma(inn), ut)

    def test_ingen_avtrykk_uten_nokkel(self):
        logg = {}
        fd.oppdater(logg, funn(doc(1, regno=REG)), {"Agder"}, D1)
        self.assertNotIn("fp", logg["1"])
        self.assertNotEqual(fd.avtrykk("a", REG), fd.avtrykk("b", REG))

    def test_nord_og_utland_utelates(self):
        logg = {}
        fd.oppdater(logg, funn(doc(1, location="Svolvær", coordinates={"lat": 68.2, "lon": 14.5}), doc(2, location="Utlandet"),
                               doc(3, location="Ålesund", coordinates={"lat": 62.47, "lon": 6.15}), doc(4, location="Tynset", coordinates={"lat": 62.28, "lon": 10.78}),
                               doc(5, coordinates=None)), {"Agder"}, D1)
        self.assertEqual(sorted(logg), ["4", "5"])

    def test_plassholderpris(self):
        logg = {}
        fd.oppdater(logg, funn(doc(1, p=1)), {"Agder"}, D1)
        self.assertEqual(logg, {})

    def test_prishistorikk(self):
        logg = {}
        for d, p in ((D1, 200_000), (D2, 200_000), (D3, 180_000), (D3, 200_000), (D4, 1)):
            fd.oppdater(logg, funn(doc(1, p=p)), {"Agder"}, d)
        self.assertEqual(logg["1"]["pr"], [[D1, 200_000]])
        fd.oppdater(logg, funn(doc(1, p=170_000)), {"Agder"}, D4)
        self.assertEqual(logg["1"]["pr"][-1], [D4, 170_000])

    def test_borte_krever_to_hele_innhentinger(self):
        logg = {}
        fd.oppdater(logg, funn(doc(1), doc(2)), {"Agder"}, D1)
        fd.oppdater(logg, funn(doc(2)), set(), D2)
        self.assertNotIn("miss", logg["1"], "et fylke som feilet, gjør ingen biler borte")
        fd.oppdater(logg, funn(doc(2)), {"Agder"}, D3)
        fd.oppdater(logg, funn(doc(2)), {"Agder"}, D3)
        self.assertEqual((logg["1"].get("st"), logg["1"]["miss"]), (None, D3))
        fd.oppdater(logg, funn(doc(2)), {"Agder"}, D4)
        self.assertEqual((logg["1"]["st"], logg["1"]["gone"]), ("borte", D3))
        fd.oppdater(logg, funn(doc(1), doc(2)), {"Agder"}, "2027-01-14")
        self.assertNotIn("st", logg["1"])

    def test_dublett_teller_en_gang(self):
        logg = {}
        fd.oppdater(logg, funn(doc(1, regno=REG), doc(2, p=190_000, regno="ek 12345")), {"Agder"}, D1)
        self.assertEqual((logg["1"].get("dup"), logg["2"].get("dup")), ("2", None))

    def test_lagt_ut_paa_nytt(self):
        logg = {}
        ts = lambda d: int(fd.dt.datetime.fromisoformat(d + "T12:00:00+01:00").timestamp() * 1000)
        fd.oppdater(logg, funn(doc(1, regno=REG, timestamp=ts("2026-12-01"))), {"Agder"}, D1, "k")
        for d in (D2, D3):
            fd.oppdater(logg, funn(doc(2, p=150_000, regno=REG, timestamp=ts(D2)), doc(3, regno="AB99999", timestamp=ts(D2))), {"Agder"}, d, "k")
        self.assertEqual(fd.finn_igjen(logg), 1)
        self.assertEqual(logg["2"]["rl"], {"id": "1", "pub": "2026-12-01", "gone": D2, "price": 200_000})
        self.assertNotIn("rl", logg["3"])

    def test_salgsform(self):
        for k, ex in (({"sales_form": 2}, "nybil"), ({"sales_form": 7}, "auksjon"), ({"model_specification": "Leasing overtas"}, "leasing"), ({"model_specification": "Delebil, selges som delebil"}, "skade"), ({}, None)):
            self.assertEqual(fd.fakta(doc(1, **k), "Agder")["ex"], ex, k)


class Tekst(unittest.TestCase):
    def test_skade(self):
        for t in ("Selges som delebil", "Motorhavari, har motorhavari", "Girkassen er defekt", "Bilen starter ikke", "reparasjonsobjekt"):
            self.assertTrue(tekst.skade_ord(t), t)
        for t in ("Ingen skader, starter hver gang", "Nylig byttet registerreim", "Følger med deler til bilen",
                  "Kun billigbiler som er å regne som reparasjonsobjekter selges uten garanti", "Garanti på alle bilar(bortsett frå rep. objekt)"):
            self.assertFalse(tekst.skade_ord(t), t)
        # Vilkårene skjuler ikke en ekte merknad senere i teksten
        self.assertTrue(tekst.skade_ord("Garanti på alle biler, bortsett fra rep.objekt. Selges som reparasjonsobjekt uten garanti."))

    def test_gammel_skaderegel_leses_paa_nytt(self):
        logg = {i: {"pub": "2026-11-01"} for i in "1234"}
        det = {"1": {"ex": "skade"}, "2": tekst.les({"desc": "selges som delebil"}), "3": {}}
        self.assertEqual(fd.koe(logg, det, "2027-01-02"), ["1", "4"])

    def test_teksten_lagres_aldri(self):
        d = tekst.les({"hk": 150, "desc": "Ring Ola på 90000000. Litt rust. 2 eiere.", "equip": ["Ring meg", "Klimaanlegg"]})
        self.assertNotIn("Ola", json.dumps(d))
        self.assertNotIn("Ring meg", d.get("eq", []))
        self.assertEqual((d["ord"], d["owners"]), (["rust"], 2))
        self.assertNotIn("ord", tekst.les({"desc": "Ingen rust. Rustfri eksos."}))


class Finn(unittest.TestCase):
    def setUp(self):
        for p in (mock.patch.dict(finn._state, {"last": 0.0, "blocked": None, "requests": 0}), mock.patch.object(finn.time, "sleep")):
            p.start()
            self.addCleanup(p.stop)

    def test_stopper_ved_sperre(self):
        for kode in (403, 429):
            finn._state["blocked"] = None
            with mock.patch.object(finn._session, "get", return_value=mock.Mock(status_code=kode)) as g:
                for _ in range(3):
                    with self.assertRaises(finn.Blocked):
                        finn.search({})
                self.assertEqual(g.call_count, 1)

    def test_pause(self):
        self.assertGreaterEqual(finn.MIN_DELAY, 1.2)
        finn._state["last"] = finn.time.monotonic()
        finn._wait()
        self.assertGreater(finn.time.sleep.call_args[0][0], 1.1)

    def test_bare_tillatte_sider(self):
        for url, p in (("https://www.finn.no/map/x", None), (finn.BASE + finn.SEARCH_PATH, {"sort": "PRICE"}), ("https://www.finn.no/mobility/item/1/x", None)):
            with self.assertRaises(ValueError):
                finn._get(url, p)

    def test_deling_faar_med_alle(self):
        biler = [{"id": i, "type": "motor", "p": (i * 7919) % 900_000, "fuel": str(i % 3) if i % 50 else None} for i in range(1, 9001)]
        kall = []

        def sok(params, page=1):
            kall.append(params)
            r = [b for b in biler if ("fuel" not in params or b["fuel"] == params["fuel"]) and params.get("price_from", 0) <= b["p"] <= params.get("price_to", 10**9)]
            teller = [{"value": str(k), "hits": sum(b["fuel"] == str(k) for b in r)} for k in range(3)]
            return {"docs": r[(page - 1) * 50:page * 50], "metadata": {"result_size": {"match_count": len(r)}, "paging": {"last": min(50, -(-len(r) // 50))}}, "filters": [{"name": "fuel", "filter_items": teller}]}
        docs, total = finn.crawl("Agder", _search=sok)
        self.assertEqual((len(docs), total), (9000, 9000))
        self.assertTrue(all(k["location"] == finn.FYLKER["Agder"] and 5 not in k["sales_form"] for k in kall))


class Hele(unittest.TestCase):
    """Hele kjøringen mot en liksom-Finn."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.rot = Path(tmp.name)
        p = mock.patch.dict(os.environ, {"BIL_NOKKEL": "test"})
        p.start()
        self.addCleanup(p.stop)

    def kjor(self, dag, docs, *flagg, feil=(), side=None):
        def crawl(fylke, deadline=None):
            if fylke in feil:
                raise feil[fylke]
            # Ett fylke uten en eneste bil regnes som feil, så de andre har én hver
            d = docs if fylke == "Agder" else [doc(900 + fd.FYLKER.index(fylke), make="Annet")]
            return {str(x["id"]): x for x in d}, len(d)
        self.lest = []

        def item(i):
            self.lest.append(i)
            return (side or {}).get(i, {"hk": 150, "country": "Norge", "body": "Stasjonsvogn", "wd": "4"})
        with mock.patch.object(fd.finn, "crawl", crawl), mock.patch.object(fd.finn, "item", item), mock.patch.object(fd, "norsk_dag", lambda: dag), \
                mock.patch.object(fd.priser, "alle", lambda *a: {"fuel": {}}), contextlib.redirect_stdout(io.StringIO()) as ut:
            self.assertEqual(fd.main(["--out", str(self.rot / "ut"), "--cache", str(self.rot / "cache/state"), *flagg]), 0)
        self.utskrift = ut.getvalue()

    def fil(self, navn):
        return json.loads((self.rot / "ut" / navn).read_text(encoding="utf-8"))

    def rader(self, navn="cars.json"):
        t = self.fil(navn)
        return {r[0]: dict(zip(t["cols"], r)) for r in t["rows"] if r[0] < 900}

    def test_to_dager(self):
        d = [doc(i, regno=f"EK{i:05}", organisation_name="Navn Navnesen") for i in range(1, 8)]
        self.kjor(D1, d)
        r = self.rader()
        self.assertEqual((len(r), r[1]["lvl"], r[1]["n"], r[1]["bo"], r[1]["wd"], r[1]["chk"]), (7, "normal", 6, "V", "4", 1))
        self.assertEqual(self.fil("meta.json")["lastOk"], D1)
        self.kjor(D1, d)
        self.assertEqual(self.lest, [], "én innhenting i døgnet")
        for dag in (D2, D3):
            self.kjor(dag, d[1:])
        self.assertEqual(list(self.rader("gone.json")), [1])
        t = self.fil("trends.json")["series"]["*|*"]
        self.assertEqual((t["n"], t["gone"]), ([16, 15, 15], [None, 1, None]))
        alt = "".join(p.read_text(encoding="utf-8") for p in (self.rot / "ut").rglob("*.json")) + self.utskrift
        self.assertFalse(re.search(r"EK0000|HEMMELIG|Navnesen", alt))

    def test_sperre_stopper_og_dagen_er_ukjent(self):
        self.kjor(D1, [doc(1)])
        self.kjor(D2, [doc(1)], feil={"Rogaland": finn.Blocked("HTTP 403")})
        m = self.fil("meta.json")
        self.assertEqual((m["lastOk"], len(m["failed"]), self.lest), (D1, 10, []))
        self.kjor(D3, [doc(1)])
        self.assertEqual(self.fil("trends.json")["series"]["*|*"]["n"], [10, None, 10])
        self.assertEqual(self.fil("meta.json")["failed"], [])

    def test_bil_i_utlandet_vises_ikke(self):
        self.kjor(D1, [doc(1), doc(2)], side={"2": {"hk": 1, "country": "Tyskland"}})
        self.assertEqual(list(self.rader()), [1])

    def test_uten_nett_endrer_ikke_loggen(self):
        self.kjor(D1, [doc(1)])
        foer = (self.rot / "cache/state/log.json.gz").read_bytes()
        self.kjor(D2, [], "--offline")
        self.assertEqual((self.rot / "cache/state/log.json.gz").read_bytes(), foer)
        self.assertEqual(list(self.rader()), [1])

    def test_odelagt_logg_stopper(self):
        self.kjor(D1, [doc(1)])
        (self.rot / "cache/state/log.json.gz").write_bytes(b"tull")
        with self.assertRaises(Exception):
            self.kjor(D2, [doc(1)])
        self.assertEqual((self.rot / "cache/state/log.json.gz").read_bytes(), b"tull")


class Forskjeller(unittest.TestCase):
    def bil(self, i, **k):
        return {"id": i, "mk": "Skoda", "md": "Octavia", "fu": "D", "g": "A", "y": 2020, "km": 100_000, "p": 200_000, "wd": "4", "level": {"lvl": "billig"}, **k}

    def test_utstyr_motor_og_hjuldrift(self):
        full = ["Hengerfeste", "Ryggekamera", "Bluetooth", "Isofix", "ABS-bremser"]
        cars = [self.bil("1", wd="F")] + [self.bil(str(n)) for n in range(2, 8)]
        det = {c["id"]: {"hk": 150, "eq": full} for c in cars}
        det["1"] = {"hk": 110, "eq": ["Bluetooth", "Isofix", "ABS-bremser", "Skinnseter", "Radio FM"]}
        r = vurdering.forskjeller(cars, det)["1"]
        self.assertEqual(r, {"hk": [150, 6], "awd": [100, 6], "eq": 6, "mis": ["krok", "kamera"], "ext": ["skinn"]})
        det["1"]["eq"] = ["Bluetooth"]
        self.assertNotIn("mis", vurdering.forskjeller(cars, det)["1"], "nesten tom utstyrsliste betyr ukjent")

    def test_for_faa_eller_ikke_lest(self):
        cars = [self.bil(str(n)) for n in range(1, 6)]
        self.assertEqual(vurdering.forskjeller(cars, {c["id"]: {"hk": 150} for c in cars}), {}, "fire lignende er for få")
        self.assertEqual(vurdering.forskjeller(cars + [self.bil("9")], {}), {})


class Uke(unittest.TestCase):
    def test_sondag_og_sju_dager(self):
        self.assertEqual([uke.siste_sondag(d) for d in ("2027-01-01", "2027-01-03", "2027-01-09")], ["2026-12-27", "2027-01-03", "2027-01-03"])
        e = lambda pub, **k: {"pub": pub, "pr": [[pub, 100_000]], "mk": "A", "md": "B", **k}
        u = uke.utgave("2027-01-03", {"1": e("2026-12-27"), "2": e("2027-01-02"), "3": e("2027-01-03"), "4": e("2026-12-26"),
                                      "5": {**e("2026-11-01"), "pr": [["2026-11-01", 100_000], ["2026-12-30", 90_000]]}, "6": e("2026-12-28", ex="skade")}, {}, "2026-12-01", 7)
        self.assertEqual((u["from"], u["to"], u["fresh"], u["cuts"], u["partial"]), ("2026-12-27", "2027-01-02", 2, 1, False))


if __name__ == "__main__":
    unittest.main()
