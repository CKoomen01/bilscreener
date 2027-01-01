import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { depreciation, loan, owning } from "../src/lib/kost.js";
import { EQUIP, explain } from "../src/lib/forklar.js";
import { checklist, progress } from "../src/lib/sjekk.js";
import { MAX_STOPS, length, mapsUrl, plan, start } from "../src/lib/rute.js";
import { DEFAULT_PROFILE } from "../src/lib/store.js";

const T = "2027-01-01";
const c = (o = {}) => ({ id: "1", mk: "Skoda", md: "Octavia", name: "Skoda Octavia", y: 2020, km: 1e5, p: 2e5, fu: "D", g: "A", sg: "F", wd: "F", level: { lvl: "billig" }, ...o });
const many = (n, o) => Array.from({ length: n }, (_, i) => c({ id: `${o.y}-${i}`, ...o }));
const near = (a, b, d = 1) => assert.ok(Math.abs(a - b) <= d, `${a} mot ${b}`);

test("verdifall leses av eldre årsmodeller", () => {
  const d = depreciation(c(), [...many(5, { y: 2020, p: 2e5 }), ...many(5, { y: 2017, p: 15e4, km: 15e4 })]);
  near(d.loss, 5e4); assert.deepEqual([d.year, d.n, d.m, d.kmGap], [2017, 5, 5, 5e4]);
  assert.equal(depreciation(c(), [...many(5, { y: 2020 }), ...many(4, { y: 2017 })]), null, "under fem biler gir ikke noe anslag");
  assert.equal(depreciation(c(), [...many(5, { y: 2020, p: 2e5 }), ...many(5, { y: 2017, p: 3e5 })]).loss, 0, "aldri negativt");
  near(depreciation(c(), [...many(5, { y: 2020, p: 2e5 }), ...many(5, { y: 2018, p: 16e4 })]).loss, 2e5 * (1 - 0.8 ** 1.5));
  assert.equal(depreciation(c(), [...many(5, { y: 2020 }), ...many(5, { y: 2017, ex: "leasing" })]), null);
});
test("lån", () => {
  const P = { ...DEFAULT_PROFILE, loan: true, equity: 0, rate: 6, years: 5 }, l = loan(1e5, P);
  near(l.pay, 1933.28, 0.01);
  near(l.pay * 36 - l.interest + l.left, 1e5, 0.01);
  assert.equal(loan(1e5, { ...P, loan: false }), null);
  assert.equal(loan(1e5, { ...P, equity: 100 }), null);
  near(loan(1e5, { ...P, rate: 0 }).pay, 1e5 / 60, 0.01);
  near(loan(1e5, { ...P, years: 2 }).left, 0, 0.01);
});
test("eierkostnad er bruk, verdifall og renter, uten avdrag", () => {
  const cars = [...many(5, { y: 2020, p: 2e5 }), ...many(5, { y: 2017, p: 15e4 })], P = { ...DEFAULT_PROFILE, loan: true };
  const o = owning(c(), { total: 3e4 }, cars, P);
  near(o.total, 9e4 + 5e4 + o.l.interest, 0.01);
  assert.equal(owning(c(), { total: 3e4 }, [], P).total, null, "ukjent verdifall er ikke null kroner");
});
test("forklaringen bruker bare det vi vet", () => {
  const like = many(6, { y: 2020, km: 6e4 });
  const x = explain(c({ wd: "F" }), { hk: 116, ord: ["rust"], ref: { hk: [150, 6], awd: [80, 6], eq: 6, mis: ["krok", "skinn"], ext: ["tak"] } }, like), t = x.rows.map(r => r.text).join(" ");
  for (const s of ["116 hk", "firehjulsdrift", "hengerfeste og skinninteriør", "rust", "soltak"]) assert.ok(t.includes(s), s);
  assert.equal(x.rows.at(-1).p, 1, "det som forklarer prisen står først");
  const u = explain(c({ km: 6e4, wd: null }), null, like);
  assert.deepEqual([u.rows, u.missing], [[], ["motorstyrke", "hjuldrift", "utstyr"]]);
  assert.ok(u.sum.includes("for få opplysninger"));
  assert.equal(explain(c({ level: { lvl: null, n: 2 } }), null, like.slice(0, 2)), null);
  assert.equal(explain(c({ ex: "skade" }), null, like), null);
});
test("samme utstyrsnøkler i Python og JavaScript", () => {
  const py = readFileSync(new URL("../scripts/vurdering.py", import.meta.url), "utf8").split("UTSTYR = ")[1].split("}.items()")[0];
  assert.deepEqual([...py.matchAll(/"(\w+)": r"/g)].map(m => m[1]).sort(), Object.keys(EQUIP).sort());
});
test("kjøpssjekken følger bilen", () => {
  const ids = x => checklist(x, { eu: "2026-12-01" }, T).flatMap(g => g.items.map(i => i.id));
  const ev = ids(c({ fu: "E", sg: "P" })), d = ids(c());
  assert.ok(ev.includes("batteri") && ev.includes("eier") && !ev.includes("dpf") && !ev.includes("automat"));
  assert.ok(d.includes("dpf") && d.includes("reim") && !d.includes("batteri") && !d.includes("eier"));
  assert.ok(ids(c({ fu: "PB" })).includes("batteri"));
  assert.equal(new Set(d).size, d.length);
  const g = checklist(c(), null, T);
  assert.deepEqual(progress(g, ["heftelser", "finnes-ikke"]).done, 1);
  assert.ok(checklist(c(), { eu: "2026-12-01" }, T)[0].items.some(i => i.text.includes("gikk ut")));
});
test("visningsruten", () => {
  const s = start("stavanger"), p = (id, lat, lon) => ({ id, lat, lon }), a = p("a", 59, 6), b = p("b", 59, 8), d = p("d", 59, 10);
  assert.deepEqual(plan(s, [d, a, b], false).map(x => x.id), ["a", "b", "d"]);
  const nine = Array.from({ length: MAX_STOPS }, (_, i) => p(`${i}`, 58 + (i * 7 % 9) / 4, 6 + (i * 5 % 9) / 2)), r = plan(s, nine, true);
  assert.deepEqual(r.map(x => x.id).sort(), nine.map(x => x.id).sort());
  assert.ok(length(s, r, true) <= length(s, nine, true));
  const u = new URL(mapsUrl(s, [a, b], false));
  assert.deepEqual([u.searchParams.get("destination"), u.searchParams.get("waypoints")], ["59,8", "59,6"]);
  const t = new URL(mapsUrl(s, [a, b], true));
  assert.deepEqual([t.searchParams.get("destination"), t.searchParams.get("waypoints")], ["58.97,5.733", "59,6|59,8"]);
});
