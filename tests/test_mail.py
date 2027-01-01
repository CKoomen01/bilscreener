"""Tester for scripts/mail.py. Sender aldri ekte e-post: smtplib er alltid erstattet."""
import contextlib
import gzip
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
import finn  # noqa: E402
import mail  # noqa: E402

HEM = {"GMAIL_USER": "avsender@example.com", "GMAIL_APP_PASSWORD": "hemmelig passord", "ALERT_TO": "mottaker@example.com"}
FASIT = json.loads((ROT / "tests/felles_fasit.json").read_text(encoding="utf-8"))
COLS = ["id", "mk", "md", "y", "km", "p", "fu", "g", "bo", "wd", "fy", "loc", "la", "lo", "sg", "org", "pub", "lvl", "diff", "n", "sus", "ex", "miss", "pr", "gd"]
D = {"d1": "2027-01-10", "d2": "2027-01-11", "d3": "2027-01-12"}


def nr(d):
    return (mail.date.fromisoformat(d) - mail.EPOKE).days


def bil(i, pub="2027-01-09", pr=None, **k):
    pr = pr or [[pub, 200_000]]
    return {"id": i, "mk": "Skoda", "md": "Octavia", "y": 2018, "km": 90_000, "p": pr[-1][1], "fu": "D", "g": "A", "fy": "Agder", "loc": "Arendal",
            "sg": "P", "pub": pub, "lvl": "billig", "diff": -120, "n": 9, "pr": pr, "first": k.pop("first", pub), **k}


def tabell(biler):
    rader = []
    for c in biler:
        r = {**c, "fy": mail.FYLKER.index(c["fy"]), "pub": nr(c["pub"]), "pr": [[nr(a), b] for a, b in c["pr"]] if len(c["pr"]) > 1 else None,
             "mk": 0, "md": 0, "loc": 0, "org": None, "gd": nr(c["gd"]) if c.get("gd") else None}
        rad = [r.get(k) for k in COLS]
        while rad[-1] is None:
            rad.pop()
        rader.append(rad)
    return {"cols": COLS, "dict": {"mk": ["Skoda"], "md": ["Octavia"], "loc": ["Arendal"], "org": []}, "rows": rader}


class FalskSMTP:
    sendt, feil = [], False

    def __init__(self, *a, **k): pass
    def __enter__(self): return self
    def __exit__(self, *a): return False

    def login(self, *a):
        if FalskSMTP.feil:
            raise mail.smtplib.SMTPAuthenticationError(535, b"avsender@example.com avvist")

    def send_message(self, m): FalskSMTP.sendt.append(m)


class Regler(unittest.TestCase):
    def test_sok_som_paa_siden(self):
        for f, ids in FASIT["sok"]["fasit"]:
            with self.subTest(f):
                self.assertEqual([int(c["id"]) for c in FASIT["sok"]["biler"] if mail.passer(c, f)], ids)
                self.assertEqual(mail.les_sok(json.dumps(f)), f)

    def test_steder_og_fylker_er_like_overalt(self):
        js = (ROT / "src/lib/logic.js").read_text(encoding="utf-8")
        steder = {k: (float(a), float(b)) for k, a, b in re.findall(r'(\w+): \["[^"]+", ([\d.]+), ([\d.]+)\]', js)}
        self.assertEqual(steder, mail.PLACES)
        self.assertEqual(list(finn.FYLKER), mail.FYLKER)
        self.assertEqual(json.loads(re.search(r"FYLKER = (\[.*?\])", js).group(1)), mail.FYLKER)

    def test_ugyldig_sok_brukes_aldri(self):
        for t in ("", "{}", "[]", "tull", '{"fy":"Agder"}', '{"fy":["Troms"]}', '{"ukjent":1}', '{"maxP":"1"}', '{"maxP":true}', '{"from":"bodo"}', '{"fy":[]}'):
            with self.subTest(t), contextlib.redirect_stdout(io.StringIO()):
                self.assertIsNone(mail.les_sok(t))


class Mail(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.rot = Path(tmp.name)
        for m in ("data", "state"):
            (self.rot / m).mkdir()
        FalskSMTP.sendt, FalskSMTP.feil = [], False
        for p in (mock.patch.object(mail.smtplib, "SMTP_SSL", FalskSMTP), mock.patch.dict(os.environ, {**HEM, "SOK": '{"fy":["Agder"]}'})):
            p.start()
            self.addCleanup(p.stop)
        os.environ.pop("LAGREDE", None)
        self.utskrift = ""

    def kjor(self, dag, biler, *flagg, borte=(), meta=None):
        def skriv(navn, v): (self.rot / "data" / navn).write_text(json.dumps(v), encoding="utf-8")
        skriv("cars.json", tabell(biler))
        skriv("gone.json", tabell(borte))
        skriv("meta.json", meta or {"lastOk": dag, "failed": [], "stale": False})
        (self.rot / "state/log.json.gz").write_bytes(gzip.compress(json.dumps({str(c["id"]): {"first": c["first"]} for c in [*biler, *borte]}).encode()))
        ut = io.StringIO()
        with mock.patch.object(mail, "i_dag", lambda: dag), contextlib.redirect_stdout(ut):
            kode = mail.main(["--data", str(self.rot / "data"), "--cache", str(self.rot / "state"), *flagg])
        self.utskrift += ut.getvalue()
        return kode

    def brev(self):
        return FalskSMTP.sendt[-1].get_body(("plain",)).get_content()

    def tilstand(self):
        return json.loads((self.rot / "state/mail.json").read_text(encoding="utf-8"))

    def test_forste_kjoring_er_bare_utgangspunkt(self):
        self.assertEqual(self.kjor(D["d1"], [bil(1)]), 0)
        self.assertEqual(FalskSMTP.sendt, [])
        self.assertEqual(self.tilstand()["til"], D["d1"])

    def test_nye_og_kutt(self):
        gammel = bil(1, pub="2026-12-01")
        self.kjor(D["d1"], [gammel])
        kuttet = bil(1, pub="2026-12-01", pr=[["2026-12-01", 200_000], [D["d2"], 180_000]])
        self.kjor(D["d2"], [kuttet, bil(2, pub=D["d2"]), bil(3, pub=D["d2"], fy="Oslo"), bil(4, pub="2026-11-01", first=D["d2"]), bil(5, pub=D["d2"], miss=1)])
        self.assertEqual(len(FalskSMTP.sendt), 1)
        t = self.brev()
        self.assertEqual(re.findall(r"item/(\d+)", t), ["2", "1"])
        self.assertIn("(−10,0 %)", t)
        self.assertEqual(FalskSMTP.sendt[0]["To"], HEM["ALERT_TO"])
        self.kjor(D["d3"], [kuttet, bil(2, pub=D["d2"])])
        self.assertEqual(len(FalskSMTP.sendt), 1, "ingenting meldes to ganger")

    def test_prisen_opp_igjen_er_ikke_kutt(self):
        self.kjor(D["d1"], [bil(1)])
        self.kjor(D["d2"], [bil(1, pr=[["2027-01-09", 200_000], [D["d2"], 220_000]])])
        self.assertEqual(FalskSMTP.sendt, [])

    def test_dag_uten_epost_mister_ingenting(self):
        self.kjor(D["d1"], [bil(1)])
        FalskSMTP.feil = True
        self.assertEqual(self.kjor(D["d2"], [bil(1), bil(2, pub=D["d2"])]), 1)
        FalskSMTP.feil = False
        self.kjor(D["d3"], [bil(1), bil(2, pub=D["d2"])])
        self.assertIn("item/2", self.brev())

    def test_hoyst_femten_biler_og_plass_til_kutt(self):
        gamle = [bil(i, pub="2026-12-01") for i in range(100, 110)]
        self.kjor(D["d1"], gamle)
        ned = [bil(i, pub="2026-12-01", pr=[["2026-12-01", 200_000], [D["d2"], 190_000]]) for i in range(100, 110)]
        self.kjor(D["d2"], ned + [bil(i, pub=D["d2"]) for i in range(200, 240)])
        ids = re.findall(r"item/(\d+)", self.brev())
        self.assertEqual((len(ids), sum(int(i) < 200 for i in ids)), (15, 5))
        self.assertIn("og 30 til", self.brev())

    def test_uten_sok_ingen_biler(self):
        for v in (None, "{}", "tull"):
            os.environ.pop("SOK", None)
            if v:
                os.environ["SOK"] = v
            self.kjor(D["d1"], [bil(1)])
            self.kjor(D["d2"], [bil(1), bil(2, pub=D["d2"])])
        self.assertEqual(FalskSMTP.sendt, [])
        self.assertNotIn("til", self.tilstand())
        os.environ["SOK"] = '{"fy":["Agder"]}'
        self.kjor(D["d3"], [bil(1), bil(3, pub=D["d3"])])
        self.assertEqual(FalskSMTP.sendt, [], "første kjøring med søk er utgangspunkt")

    def test_lagrede(self):
        os.environ["LAGREDE"] = '["777777", "888888"]'
        self.kjor(D["d1"], [bil(777777, fy="Oslo"), bil(888888, fy="Oslo")])
        self.kjor(D["d2"], [bil(777777, fy="Oslo", pr=[["2027-01-09", 200_000], [D["d2"], 210_000]])], borte=[bil(888888, fy="Oslo", gd=D["d1"])])
        t = self.brev()
        self.assertIn("LAGREDE BILER (2)", t)
        self.assertIn("(+5,0 %)", t)
        self.assertIn("Det betyr ikke alltid at bilen er solgt", t)

    def test_ingen_opplysninger_i_logg_eller_tilstand(self):
        os.environ["LAGREDE"] = '["777777"]'
        self.kjor(D["d1"], [bil(777777)])
        self.kjor(D["d2"], [bil(777777, pr=[["2027-01-09", 200_000], [D["d2"], 150_000]]), bil(999999, pub=D["d2"])])
        FalskSMTP.feil = True
        self.kjor(D["d3"], [bil(777777), bil(666666, pub=D["d3"])])
        alt = self.utskrift + json.dumps(self.tilstand())
        for ord_ in ("777777", "999999", "666666", "Agder", "Skoda", "example.com", "hemmelig"):
            self.assertNotIn(ord_, alt)

    def test_en_epost_om_dagen(self):
        self.kjor(D["d1"], [bil(1)])
        self.kjor(D["d2"], [bil(1), bil(2, pub=D["d2"])])
        self.kjor(D["d2"], [bil(1), bil(2, pub=D["d2"]), bil(3, pub=D["d2"])])
        self.assertEqual(len(FalskSMTP.sendt), 1)

    def test_feil_meldes_en_gang(self):
        feil = {"lastOk": D["d1"], "failed": ["Oslo"], "stale": True}
        self.kjor(D["d1"], [bil(1)])
        self.kjor(D["d2"], [bil(1)], "--nytt-forsok-senere", meta=feil)
        self.assertEqual(len(FalskSMTP.sendt), 0)
        self.kjor(D["d2"], [bil(1)], meta=feil)
        self.assertIn("feilet for: Oslo", self.brev())
        self.kjor(D["d3"], [bil(1)], meta=feil)
        self.assertEqual(len(FalskSMTP.sendt), 1)
        self.kjor("2027-01-13", [bil(1)])
        self.assertIn("virker igjen", self.brev())

    def test_mistenkelig_pris_er_varsel(self):
        self.kjor(D["d1"], [bil(1)])
        self.kjor(D["d2"], [bil(1), bil(2, pub=D["d2"], sus=1, lvl=None, diff=-700), bil(3, pub=D["d2"])])
        self.assertEqual(re.findall(r"item/(\d+)", self.brev()), ["3", "2"])
        self.assertIn("svindel", self.brev())

    def test_html_er_trygg(self):
        i = {**mail.TOMT, "nye": [{**bil(1), "mk": "<script>", "pr": []}]}
        self.assertNotIn("<script>", mail.lag_html(i))

    def test_test_og_feilmelding(self):
        self.kjor(D["d1"], [bil(1)], "--test")
        self.assertTrue(FalskSMTP.sendt[0]["Subject"].startswith("[TEST]"))
        self.assertFalse((self.rot / "state/mail.json").exists())
        self.kjor(D["d1"], [], "--jobb-feilet", "https://x.no/1")
        self.assertIn("https://x.no/1", self.brev())

    def test_uten_hemmeligheter(self):
        os.environ["GMAIL_USER"] = ""
        self.assertEqual(self.kjor(D["d1"], [bil(1)]), 0)
        self.assertFalse((self.rot / "state/mail.json").exists())


if __name__ == "__main__":
    unittest.main()
