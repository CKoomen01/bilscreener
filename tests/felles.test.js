import test from "node:test";
import assert from "node:assert/strict";
import worker from "../deling/src/index.js";
import { cleanDoc, newCode, pull, push, validCode } from "../src/lib/shared.js";

const kv = new Map(), env = { LISTER: { get: async k => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v) } };
const O = "https://ckoomen01.github.io", call = (path, o = {}) => worker.fetch(new Request(`https://w.test${path}`, { ...o, headers: { Origin: O, ...o.headers } }), env);
globalThis.fetch = (u, o = {}) => call(new URL(u).pathname, { method: o.method, body: o.body });
const id = "a".repeat(64), body = "x".repeat(40);

test("to personer deler liste, og serveren ser bare kryptert tekst", async () => {
  const code = newCode();
  assert.ok(validCode(code));
  assert.equal(await pull("https://w.test", code, "b"), null);
  await push("https://w.test", code, "a", { name: "Test", votes: { 476462637: "ja" }, saved: ["476462637"] });
  assert.deepEqual(await pull("https://w.test", code, "a"), { name: "Test", votes: { 476462637: "ja" }, saved: ["476462637"] });
  const raw = [...kv].flat().join(" ");
  for (const s of ["476462637", "Test", code]) assert.ok(!raw.includes(s));
  assert.equal(await pull("https://w.test", newCode(), "a"), null);
});
test("ukjent innhold kastes", () => assert.deepEqual(cleanDoc({ name: 5, votes: { "<b>": "ja", 123456: "hei", 1234567: "nei" }, saved: ["x", 1234567], note: "hemmelig" }), { name: "5", votes: { 1234567: "nei" }, saved: ["1234567"] }));
test("tjenesten avviser det den skal", async () => {
  assert.equal((await call(`/l/${id}/a`, { headers: { Origin: "https://ond.no" } })).status, 403);
  assert.equal((await call(`/l/${id}/c`)).status, 404);
  assert.equal((await call(`/l/abc/a`)).status, 404);
  assert.equal((await call(`/l/${id}/a`, { method: "DELETE" })).status, 405);
  assert.equal((await call(`/l/${id}/a`, { method: "PUT", body: "x".repeat(70000) })).status, 413);
  assert.equal((await call(`/l/${id}/a`, { method: "PUT", body: "<script>alert(1)</script>" })).status, 400);
  assert.equal((await call(`/l/${id}/a`, { method: "PUT", body })).status, 204);
  assert.equal((await call(`/l/${id}/a`, { method: "OPTIONS" })).status, 204);
});
