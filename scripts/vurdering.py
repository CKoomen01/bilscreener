"""Prisnivå mot lignende biler. Samme regel står i src/lib/logic.js, og tests/felles_fasit.json prøves mot begge."""
from __future__ import annotations

import re
from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict
from itertools import chain
from statistics import median

MIN_LIKE = 5
GRENSE = 0.08
MISTENKELIG = -0.5
AAR = 1
KM = 0.25


def kan_sammenlignes(c: dict) -> bool:
    return bool(not c.get("ex") and not c.get("dup") and c.get("mk") and c.get("md") and c.get("y") and c.get("g")
                and c.get("fu") and c.get("fu") != "A" and c.get("km") is not None and c.get("p"))


def sett_nivaa(cars: list[dict]) -> None:
    """Setter `level` på hver bil: {lvl, med, diff, n, sus}. Kriteriene utvides aldri."""
    grupper = defaultdict(list)
    for c in cars:
        c["level"] = {"lvl": None, "n": 0}
        if kan_sammenlignes(c):
            grupper[c["mk"], c["md"], c["fu"], c["g"], c["y"]].append((c["km"], c["p"], c))
    km = {}
    for k, g in grupper.items():
        g.sort(key=lambda x: (x[0], x[1]))
        km[k] = [x[0] for x in g]
    for (mk, md, fu, g, y), egne in grupper.items():
        naboer = [k for k in ((mk, md, fu, g, y + d) for d in range(-AAR, AAR + 1)) if k in grupper]
        for egen_km, pris, c in egne:
            lo, hi = egen_km * (1 - KM), egen_km * (1 + KM)
            priser = []
            for k in naboer:
                priser += [x[1] for x in grupper[k][bisect_left(km[k], lo):bisect_right(km[k], hi)]]
            priser.remove(pris)  # bilen selv
            n = len(priser)
            c["level"]["n"] = n
            if n < MIN_LIKE:
                continue
            med = median(priser)
            diff = round(pris / med - 1, 9)  # nøyaktig 8 % skal telle som 8 %
            sus = diff < MISTENKELIG
            c["level"].update(med=round(med), diff=round(diff, 4), sus=sus,
                              lvl=None if sus else "billig" if diff <= -GRENSE else "dyr" if diff >= GRENSE else "normal")


# ---------- Hva som skiller bilen fra de lignende ----------

# Utstyr som ofte betyr noe for prisen. Finn har flere navn på det samme. Samme nøkler står i src/lib/forklar.js.
UTSTYR = {k: re.compile(p, re.I) for k, p in {
    "krok": r"hengerfeste|tilhengerfeste", "skinn": r"skinninteriør|skinnseter|helskinn", "acc": r"cruise\w* .*adapt|adapt\w* cruise", "kamera": r"ryggekamera|360",
    "navi": r"navigasjon", "bakluke": r"bakluke.*elek|elek\w* bakluke", "tak": r"panorama|soltak|glasstak", "hud": r"head.?up", "luft": r"luftfjæring",
    "varme": r"oppvarmede seter, foran", "keyless": r"keyless|nøkkelløs", "led": r"led-lykter|matrix|xenon", "vinter": r"vinterdekk|vinterhjul",
}.items()}


def utstyr(eq) -> frozenset:
    return frozenset(k for k, p in UTSTYR.items() if any(p.search(x) for x in eq or ()))


def forskjeller(cars: list[dict], det: dict) -> dict[str, dict]:
    """Motorstyrke, firehjulsdrift og utstyr hos de lignende bilene, for biler som er vurdert og lest. Påvirker aldri nivået."""
    grupper = defaultdict(list)
    for c in cars:
        if kan_sammenlignes(c):
            d = det.get(c["id"]) or {}
            eq = d.get("eq") or []
            # Under fem punkter betyr som regel at selgeren ikke har fylt ut listen
            grupper[c["mk"], c["md"], c["fu"], c["g"], c["y"]].append((c["km"], c["id"], d.get("hk"), c.get("wd"), utstyr(eq) if len(eq) >= 5 else None, c))
    km = {}
    for k, g in grupper.items():
        g.sort(key=lambda x: (x[0], x[1]))
        km[k] = [x[0] for x in g]
    ut = {}
    for (mk, md, fu, g, y), egne in grupper.items():
        naboer = [k for k in ((mk, md, fu, g, y + d) for d in range(-AAR, AAR + 1)) if k in grupper]
        for egen_km, i, _, _, eget, c in egne:
            if i not in det or not (c["level"].get("lvl") or c["level"].get("sus")):
                continue
            lo, hi = egen_km * (1 - KM), egen_km * (1 + KM)
            like = [x for k in naboer for x in grupper[k][bisect_left(km[k], lo):bisect_right(km[k], hi)] if x[1] != i]
            r = {}
            hk = [x[2] for x in like if x[2]]
            if len(hk) >= MIN_LIKE:
                r["hk"] = [round(median(hk)), len(hk)]
            hjul = [x[3] for x in like if x[3]]
            if len(hjul) >= MIN_LIKE:
                r["awd"] = [round(100 * hjul.count("4") / len(hjul)), len(hjul)]
            lister = [x[4] for x in like if x[4] is not None]
            if eget is not None and len(lister) >= MIN_LIKE:
                n = Counter(chain.from_iterable(lister))
                r["eq"] = len(lister)
                mangler = [k for k in UTSTYR if k not in eget and n[k] >= 0.6 * len(lister)]
                ekstra = [k for k in UTSTYR if k in eget and n[k] <= 0.25 * len(lister)]
                r.update({k: v for k, v in (("mis", mangler), ("ext", ekstra)) if v})
            if r:
                ut[i] = r
    return ut
