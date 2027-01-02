import test from "node:test";
import assert from "node:assert/strict";
import { matches, rangeOf } from "../src/lib/logic.js";
import { NO_FILTER } from "../src/lib/store.js";
import { changes, count, describe, folded, isHidden, markSeen, priceMove, searchKey, snapshot, track, unseen } from "../src/lib/folg.js";

const F = o => ({ ...NO_FILTER, ...o });
test("samme valg gir samme søk, uansett rekkefølge og sortering", () => {
  assert.equal(searchKey(F({ fy: ["Oslo", "Agder"], sort: "pris" })), searchKey(F({ fy: ["Agder", "Oslo"] })));
  assert.notEqual(searchKey(F({ maxP: 1 })), searchKey(F({ maxP: 2 })));
  assert.equal(searchKey(NO_FILTER), "[]");
});
test("navnet på et søk sier hva det gjelder", () => {
  assert.equal(describe(F({ mk: ["Toyota", "Kia"], md: ["Toyota|RAV4"], maxP: 3e5, fy: ["Rogaland"] })).replace(/\s/g, " "), "Toyota RAV4, Kia, til 300 000 kr, Rogaland");
  assert.equal(describe(F({ fu: ["el"], minR: 400 })), "Elektrisk, Rekkevidde fra 400 km");
  assert.equal(describe(NO_FILTER), "Alle biler");
});
test("hvert foldet valg kan fjernes alene", () => {
  let f = F({ fu: ["el", "diesel"], bo: ["S"], g: "A", level: "billig", sg: "P", minY: 2015, minR: 300, from: "oslo", maxDist: 50, awd: true, onlyNew: true, onlyCut: true, q: "x" });
  let n = folded(f).length;
  assert.equal(n, 13);
  while (n) { f = { ...f, ...folded(f)[0].clear }; assert.equal(folded(f).length, --n); }
});
test("nye biler og priskutt siden sist", () => {
  const seen = snapshot([{ id: "1", p: 100 }, { id: "2", p: 100 }, { id: "3", p: 100 }]);
  const ch = changes([{ id: "1", p: 100 }, { id: "2", p: 90 }, { id: "3", p: 110 }, { id: "4", p: 50 }, { id: "5", p: 100, also: ["1"] }], seen);
  assert.deepEqual(ch, { 2: "kutt", 4: "ny" });
  assert.deepEqual(count(ch), { ny: 1, kutt: 1 });
});
test("lagrede biler: endringen telles til du har sett den, men vises etterpå", () => {
  const at = (...l) => new Map(l.map(c => [c.id, c]));
  let b = track({}, ["1", "2", "9"], at({ id: "1", p: 100 }, { id: "2", p: 200 }));
  assert.deepEqual(Object.keys(b), ["1", "2"]);
  assert.equal(track(b, ["1", "2"], at()), b);
  const now = at({ id: "1", p: 80 }, { id: "2", p: 200, status: "borte" });
  assert.deepEqual(unseen(b, now), ["1", "2"]);
  b = markSeen(b, now);
  assert.deepEqual(unseen(b, now), []);
  assert.equal(priceMove(now.get("1"), b).diff, -20);
  assert.equal(priceMove(now.get("2"), b), null);
  assert.deepEqual(Object.keys(track(b, ["2"], now)), ["2"]);
});
test("en bil som ikke er i dataene teller ikke som endret", () => assert.deepEqual(unseen({ 1: { p: 1, seen: 1 } }, new Map()), []));
test("skjult gjelder alle annonsene til bilen", () => {
  assert.ok(isHidden({ id: "1", also: ["2"] }, new Set(["2"])));
  assert.ok(!isHidden({ id: "1", also: [] }, new Set(["2"])));
});
test("rekkevidde gjelder elbiler, og umulige tall er ukjent", () => {
  assert.equal(rangeOf({ fu: "E", r: 131000 }), null);
  assert.equal(rangeOf({ fu: "PB", r: 600 }), null);
  const ok = r => matches({ fu: "E", r }, F({ minR: 400 }), "2027-01-02");
  assert.deepEqual([399, 400, null, 1, 131000].map(ok), [false, true, false, false, false]);
});
