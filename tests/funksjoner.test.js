import test from "node:test";
import assert from "node:assert/strict";
import { agree, bargaining, best, daysOut, forBudget, latestIssue } from "../src/lib/more.js";
import { baseQuestions } from "../src/lib/questions.js";
import { runningCost } from "../src/lib/kost.js";
import { levelOf } from "../src/lib/logic.js";
import { DEFAULT_COSTS, DEFAULT_PROFILE, NO_FILTER } from "../src/lib/store.js";
import { toFilter } from "../src/lib/agent.js";

const T = "2027-01-01";
const c = (o = {}) => ({ id: "1", mk: "Skoda", md: "Octavia", name: "Skoda Octavia", y: 2018, km: 9e4, p: 2e5, fu: "D", g: "A", fy: "Agder", sg: "P", pub: "2026-12-01", prices: [["2026-12-01", 2e5]], level: { lvl: null }, ...o });

test("beste verdi markeres bare når det er forskjell", () => {
  assert.deepEqual([best([3, null, 1], -1), best([3, 5], 1), best([3, 3], 1), best([3, null], 1), best([3, 5], 0)], [1, 5, null, null, null]);
});
test("forhandlingsrom", () => {
  const ute = Array.from({ length: 6 }, (_, i) => c({ id: `s${i}` }));
  assert.equal(bargaining(c({ ex: "skade" }), null, ute, [], T), null);
  assert.equal(bargaining(c({ pub: "2026-12-28" }), null, ute, [], T).room, "lite");
  const b = bargaining(c({ pub: "2026-07-01", prices: [["2026-07-01", 21e4], ["2026-12-01", 2e5]] }), null, ute, [], T);
  assert.deepEqual([b.room, b.pace.kind, b.pace.n], ["godt", "ute", 6]);
  assert.equal(bargaining(c(), null, ute.slice(0, 4), [], T).pace, null);
  assert.equal(bargaining(c(), null, ute, Array.from({ length: 5 }, (_, i) => c({ id: `g${i}`, days: 12 })), T).pace.kind, "borte");
  assert.equal(daysOut(c({ relist: { pub: "2026-10-01" } }), T), 92);
});
test("spørsmålene følger fakta", () => {
  const q = baseQuestions(c({ km: 15e4, relist: { pub: "2026-10-01" }, level: { sus: true } }), { ord: ["rust"], owners: 2 }, T).join(" ");
  for (const s of ["uvanlig lav", "forrige gang", "pant", "rust", "partikkelfilter", "automatgiret"]) assert.ok(q.includes(s), s);
  assert.ok(!q.includes("Hvor mange eiere"));
  assert.ok(baseQuestions(c({ fu: "E" }), null, T).some(s => s.includes("batterihelse")));
});
test("kjøreprofilen endrer kostnaden, men aldri prisnivået", () => {
  const m = { fuel: { bensin: [["2026-12", 22]], diesel: [["2026-12", 21]] }, power: {} }, cars = [c(), ...Array.from({ length: 5 }, (_, i) => c({ id: `p${i}`, p: 25e4 }))];
  const cost = km => runningCost(c(), null, { ...DEFAULT_PROFILE, kmYear: km }, DEFAULT_COSTS, m, 2027);
  const a = cost(10000), b = cost(30000);
  assert.ok(b.total > a.total && b.perKm < a.perKm);
  assert.equal(a.total, a.rows.reduce((s, r) => s + r[1], 0));
  assert.equal(levelOf.length, 2);
  assert.equal(levelOf(cars[0], cars).lvl, "billig");
  assert.equal(runningCost(c(), null, DEFAULT_PROFILE, DEFAULT_COSTS, { fuel: {} }, 2027), null, "ukjent pris er ikke null kroner");
});
test("budsjett: 85–100 % av beløpet og minst fem biler", () => {
  const l = Array.from({ length: 5 }, (_, i) => c({ id: `${i}`, p: 9e4 + i * 1000 }));
  assert.deepEqual(forBudget([...l, c({ id: "x", p: 8e4 }), c({ id: "y", p: 11e4 })], 1e5).map(r => r.n), [5]);
  assert.equal(forBudget(l.slice(1), 1e5).length, 0);
});
test("ukens utgave kommer søndag", () => assert.deepEqual([latestIssue("2027-01-01"), latestIssue("2027-01-03")], ["2026-12-27", "2027-01-03"]));
test("felles liste: enige, uenige og venter", () => {
  const g = agree({ a: "ja", b: "ja", c: "nei", d: "kanskje", f: "nei" }, { a: "kanskje", b: "nei", c: "nei", g: "ja", d: "ja" }, ["e"], []);
  assert.deepEqual([g.enige.sort(), g.uenige, g.venter.sort(), g.nei.sort()], [["a", "d"], ["b"], ["e", "g"], ["c", "f"]]);
});
test("assistentens valg blir til filtre", () => {
  const cars = [c(), c({ id: "2", mk: "Volkswagen", md: "Golf VII", name: "Volkswagen Golf VII" })];
  const f = toFilter({ modeller: ["Golf"], fylker: ["Troms", "Oslo"], maks_pris: 2e5, drivstoff: ["diesel"] }, cars);
  assert.deepEqual(f, { ...NO_FILTER, mk: ["Volkswagen"], md: ["Volkswagen|Golf VII"], fy: ["Oslo"], fu: ["diesel"], maxP: 2e5 });
});
