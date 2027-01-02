// Lagrede søk, skjulte biler og endringer på lagrede biler. Ren og testbar. Alt ligger bare i nettleseren.
import { BODY, FUELS, GEAR, LEVEL, PLACES } from "./logic.js";
import { kr, num } from "./format.js";

/** Et lagret søk husker hver bil som passet. Flere enn dette er ikke et søk, men hele markedet. */
export const MAX_HITS = 2000;

/** Samme valg gir samme nøkkel, uansett rekkefølge og sortering. */
export const searchKey = f => JSON.stringify(Object.keys(f).filter(k => k !== "sort" && (Array.isArray(f[k]) ? f[k].length : f[k])).sort().map(k => [k, Array.isArray(f[k]) ? [...f[k]].sort() : f[k]]));

const span = (a, b, show, unit = "") => (a && b ? `${show(a)}–${show(b)}${unit}` : a ? `fra ${show(a)}${unit}` : `til ${show(b)}${unit}`);
/** Valgene som ligger under «Flere filtre»: [{ text, clear }]. `clear` er det som må settes for å fjerne valget. */
export function folded(f) {
  const r = [], add = (text, clear) => r.push({ text, clear });
  for (const k of f.fu || []) add(FUELS[k][0], { fu: f.fu.filter(x => x !== k) });
  for (const k of f.bo || []) add(BODY[k], { bo: f.bo.filter(x => x !== k) });
  if (f.g) add(GEAR[f.g], { g: "" });
  if (f.level) add(LEVEL[f.level], { level: "" });
  if (f.sg) add(f.sg === "P" ? "Privat" : "Forhandler", { sg: "" });
  if (f.minY || f.maxY) add(`Årsmodell ${span(f.minY, f.maxY, String)}`, { minY: 0, maxY: 0 });
  if (f.minR) add(`Rekkevidde ${span(f.minR, 0, num, " km")}`, { minR: 0 });
  if (f.from && f.maxDist) add(`${num(f.maxDist)} km fra ${PLACES[f.from]?.[0]}`, { maxDist: 0 });
  if (f.awd) add("Firehjulsdrift", { awd: false });
  if (f.onlyNew) add("Siste sju dager", { onlyNew: false });
  if (f.onlyCut) add("Satt ned i pris", { onlyCut: false });
  if (f.q?.trim()) add(`«${f.q.trim()}»`, { q: "" });
  return r;
}
/** Navnet på et lagret søk, for eksempel «Toyota RAV4, til 300 000 kr, Rogaland». */
export function describe(f) {
  const alone = f.mk.filter(m => !f.md.some(x => x.startsWith(`${m}|`)));
  const r = [...f.md.map(x => x.replace("|", " ")), ...alone];
  if (f.minP || f.maxP) r.push(span(f.minP, f.maxP, num, " kr"));
  if (f.maxKm) r.push(`til ${num(f.maxKm)} km`);
  r.push(...folded(f).map(x => x.text), ...f.fy);
  return r.join(", ").replace(/^./, c => c.toUpperCase()) || "Alle biler";
}

export const snapshot = list => Object.fromEntries(list.map(c => [c.id, c.p]));
/** { finnkode: "ny" | "kutt" } for det som er kommet siden `seen`. En bil med flere annonser er kjent hvis én av dem er sett. */
export function changes(list, seen) {
  const r = {};
  for (const c of list) {
    const old = seen[c.id] ?? c.also?.map(x => seen[x]).find(p => p != null);
    if (old == null) r[c.id] = "ny"; else if (c.p < old) r[c.id] = "kutt";
  }
  return r;
}
export const count = ch => { const v = Object.values(ch); return { ny: v.filter(x => x === "ny").length, kutt: v.filter(x => x === "kutt").length }; };

export const isHidden = (c, hidden) => hidden.has(c.id) || !!c.also?.some(x => hidden.has(x));

// ── Lagrede biler: { finnkode: { p: prisen da du lagret, seen: det du sist så } } ──
export const state = c => (c.status ? "borte" : c.p);
/** Husker prisen for nye lagrede biler og glemmer dem som er fjernet. Samme objekt tilbake når ingenting er endret. */
export function track(base, saved, byId) {
  const n = {};
  for (const id of saved) { const c = byId.get(id); if (base[id]) n[id] = base[id]; else if (c) n[id] = { p: c.p, seen: state(c) }; }
  const a = Object.keys(n);
  return a.length === Object.keys(base).length && a.every(k => n[k] === base[k]) ? base : n;
}
export const unseen = (base, byId) => Object.keys(base).filter(id => { const c = byId.get(id); return c && state(c) !== base[id].seen; });
export const markSeen = (base, byId) => { const u = unseen(base, byId); return u.length ? { ...base, ...Object.fromEntries(u.map(id => [id, { ...base[id], seen: state(byId.get(id)) }])) } : base; };
/** Prisendring siden bilen ble lagret, eller null */
export function priceMove(c, base) {
  const b = base[c.id] || c.also?.map(x => base[x]).find(Boolean);
  if (!b || b.p === c.p) return null;
  return { diff: c.p - b.p, text: `${kr(Math.abs(c.p - b.p))} ${c.p < b.p ? "ned" : "opp"} siden du lagret den` };
}
