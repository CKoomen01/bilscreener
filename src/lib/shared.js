// Felles liste for to. Koden i lenken blir aldri sendt til serveren: den gir både adressen og krypteringsnøkkelen.
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = u8 => btoa(Array.from(u8, c => String.fromCharCode(c)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const sha = s => crypto.subtle.digest("SHA-256", enc.encode(s));

export const newCode = () => b64(crypto.getRandomValues(new Uint8Array(24)));
export const validCode = c => /^[A-Za-z0-9_-]{32}$/.test(c || "");
export async function derive(code) {
  const id = Array.from(new Uint8Array(await sha(`liste:${code}`)), b => b.toString(16).padStart(2, "0")).join("");
  return { id, key: await crypto.subtle.importKey("raw", await sha(`nokkel:${code}`), "AES-GCM", false, ["encrypt", "decrypt"]) };
}
export async function seal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(obj))));
  return b64(new Uint8Array([...iv, ...data]));
}
export async function unseal(key, text) {
  const u = unb64(text);
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, key, u.slice(12))));
}

/** Den andre ser navn, stemmer og lagrede biler. Notater deles ikke. Ukjent innhold kastes. */
export function cleanDoc(d) {
  const votes = {};
  for (const [k, v] of Object.entries(d?.votes || {})) if (/^\d{5,12}$/.test(k) && ["ja", "kanskje", "nei"].includes(v)) votes[k] = v;
  return { name: String(d?.name || "").slice(0, 30), votes, saved: (Array.isArray(d?.saved) ? d.saved : []).map(String).filter(x => /^\d{5,12}$/.test(x)) };
}
export async function pull(base, code, slot) {
  const { id, key } = await derive(code);
  const r = await fetch(`${base}/l/${id}/${slot}`, { cache: "no-store" });
  if (r.status === 204) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return cleanDoc(await unseal(key, await r.text()));
}
export async function push(base, code, slot, doc) {
  const { id, key } = await derive(code);
  const r = await fetch(`${base}/l/${id}/${slot}`, { method: "PUT", body: await seal(key, cleanDoc(doc)) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
}
