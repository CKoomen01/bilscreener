"""Prisnivå mot lignende biler. Samme regel står i src/lib/logic.js, og tests/felles_fasit.json prøves mot begge."""
from __future__ import annotations

from bisect import bisect_left, bisect_right
from collections import defaultdict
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
