import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyFilters, decode, lastCut, levelOf, matches, median, peers, weekly } from "../src/lib/logic.js";
import { NO_FILTER, filterCode } from "../src/lib/store.js";

const F = JSON.parse(readFileSync(new URL("./felles_fasit.json", import.meta.url)));
const c = (o = {}) => ({ id: "1", mk: "Skoda", md: "Octavia", name: "Skoda Octavia", y: 2018, km: 9e4, p: 2e5, fu: "D", g: "A", fy: "Agder", pub: "2027-01-01", prices: [], level: { lvl: null }, ...o });
const ids = (l, f) => applyFilters(l, { ...NO_FILTER, ...f }, "2027-01-02").map(x => x.id);

test("prisnivå har samme fasit som innhentingen", () => {
  const cars = F.nivaa.biler;
  for (const [id, [lvl, med, n]] of Object.entries(F.nivaa.fasit)) {
    const r = levelOf(cars.find(x => x.id === id), cars);
    assert.deepEqual([r.lvl, r.med ?? null, r.n], [lvl, med, n], `bil ${id}`);
  }
  assert.ok(levelOf(cars[6], cars).sus);
});
test("nøyaktig 8 % teller som 8 %", () => {
  for (const [p, lvl] of [[92000, "billig"], [92100, "normal"], [107900, "normal"], [108000, "dyr"]]) {
    const l = [c({ id: "x", p }), ...Array.from({ length: 5 }, (_, i) => c({ id: `p${i}`, p: 1e5 }))];
    assert.equal(levelOf(l[0], l).lvl, lvl, p);
  }
});
test("filtrene har samme fasit som e-posten", () => {
  for (const [f, want] of F.sok.fasit) {
    const cars = F.sok.biler.map(x => ({ ...x, lat: x.la, lon: x.lo, level: { lvl: x.lvl ?? null } }));
    assert.deepEqual(cars.filter(x => matches(x, { ...NO_FILTER, ...f }, "2027-01-01")).map(x => +x.id), want, JSON.stringify(f));
    assert.deepEqual(filterCode({ ...NO_FILTER, ...f }), f);
  }
});
test("ingenting er valgt fra start", () => {
  assert.equal(ids([c(), c({ id: "2", fy: "Oslo", km: null, g: null })], {}).length, 2);
  assert.deepEqual(filterCode({ ...NO_FILTER, sort: "pris", onlyNew: true }), {});
});
test("borte og skadde biler er aldri lignende", () => {
  const l = [c(), c({ id: "2" }), c({ id: "3", status: "borte" }), c({ id: "4", ex: "skade" }), c({ id: "5", y: 2020 })];
  assert.deepEqual(peers(l[0], l).map(x => x.id), ["2"]);
});
test("biler uten prisnivå sorteres sist", () => {
  const l = [c({ level: { lvl: null, diff: -0.7, sus: true } }), c({ id: "2", level: { lvl: "billig", diff: -0.1 } }), c({ id: "3", level: { lvl: "billig", diff: -0.2 } })];
  assert.deepEqual(ids(l, { sort: "billigst" }), ["3", "2", "1"]);
});
test("siste priskutt", () => {
  assert.equal(lastCut({ prices: [["a", 100], ["b", 110]] }), null);
  assert.equal(lastCut({ prices: [["a", 100], ["b", 90], ["c", 95]] }).date, "b");
});
test("tabellen leses, og manglende verdier er null", () => {
  const [x] = decode({ cols: ["id", "mk", "md", "y", "km", "p", "fy", "pub", "diff", "gd"], dict: { mk: ["Skoda"], md: ["Octavia"], loc: [], org: [] }, rows: [[123456, 0, 0, 2018, null, 1e5, 1, 2557]] });
  assert.deepEqual([x.id, x.name, x.km, x.fy, x.pub, x.level.diff, x.g, x.prices], ["123456", "Skoda Octavia", null, "Agder", "2027-01-01", null, null, [["2027-01-01", 1e5]]]);
});
test("uker uten data er hull", () => assert.deepEqual(weekly(["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-09"], [1, null, null, 2]).map(x => x.value), [1, null, 2]));
test("median hopper over ukjente", () => assert.equal(median([3, 1, 2, null]), 2));
