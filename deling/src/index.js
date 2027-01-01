// GET og PUT av én kryptert tekst per person: /l/<64 heksategn>/<a|b>. Tjenesten kan ikke lese innholdet.
const ORIGINS = [/^https:\/\/ckoomen01\.github\.io$/, /^http:\/\/localhost:\d+$/];
const MAX = 64 * 1024;
const TTL = 400 * 24 * 3600; // slettes av seg selv etter 400 dager uten endring

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const ok = ORIGINS.some(re => re.test(origin));
    const headers = { "Access-Control-Allow-Origin": ok ? origin : "https://ckoomen01.github.io", "Access-Control-Allow-Methods": "GET, PUT, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", "Cache-Control": "no-store", Vary: "Origin" };
    const svar = (status, body = null) => new Response(body, { status, headers });
    if (!ok) return svar(403);
    if (req.method === "OPTIONS") return svar(204);
    const m = /^\/l\/([0-9a-f]{64})\/([ab])$/.exec(new URL(req.url).pathname);
    if (!m) return svar(404);
    const key = `${m[1]}:${m[2]}`;
    if (req.method === "GET") {
      const v = await env.LISTER.get(key);
      return v == null ? svar(204) : svar(200, v);
    }
    if (req.method !== "PUT") return svar(405);
    if (Number(req.headers.get("Content-Length") || 0) > MAX) return svar(413);
    const body = await req.text();
    if (body.length > MAX) return svar(413);
    if (!/^[A-Za-z0-9_-]{20,}$/.test(body)) return svar(400);
    await env.LISTER.put(key, body, { expirationTtl: TTL });
    return svar(204);
  },
};
