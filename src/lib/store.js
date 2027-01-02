// Alt du lagrer ligger bare i denne nettleseren. Navnene begynner på «bil.», fordi boligsiden har samme nettadresse og egne navn.
import { useSyncExternalStore } from "react";

const mem = new Map();
const storage = typeof localStorage === "undefined" ? { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) } : localStorage;
const isObj = v => v && typeof v === "object" && !Array.isArray(v);
const read = key => { try { return JSON.parse(storage.getItem(key)); } catch { return null; } };

/** `old` henter verdien fra siden slik den var før ombyggingen, én gang. */
function createStore(key, fallback, old) {
  let state = read(key) ?? old?.() ?? fallback;
  if (isObj(fallback)) state = isObj(state) ? { ...fallback, ...state } : fallback;
  else if (Array.isArray(fallback) && !Array.isArray(state)) state = fallback;
  const subs = new Set();
  return {
    get: () => state,
    set(next) {
      state = typeof next === "function" ? next(state) : next;
      try { storage.setItem(key, JSON.stringify(state)); } catch { /* full eller blokkert */ }
      subs.forEach(fn => fn());
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
const pick = (o, keys) => o && Object.fromEntries(keys.filter(k => o[k] != null).map(k => [k, o[k]]));
const isId = x => /^\d{5,12}$/.test(x);

// Kjøreprofilen viser bare hva bilen koster å bruke. Den påvirker ikke prisvurderingen.
export const DEFAULT_PROFILE = { kmYear: 15000, highway: 50, sbTrips: 6, homeCharge: true, homeShare: 85, zone: "NO2", tariff: "spot", tollMonth: 40, loan: false, equity: 35, rate: 7, years: 5 };
// null = hentes fra datakildene
export const DEFAULT_COSTS = { bensin: null, diesel: null, spot: null, grid: 0.55, fastCharge: 4.9, tripFossil: 330, tripEl: 190, tollFossil: 30, tollEl: 12, insBase: 3500, insPct: 1.6, tiresKm: 0.15 };

export const settingsStore = createStore("bil.innstillinger", { apiKey: "", model: "", models: [], theme: "system" }, () => pick(read("bs.settings"), ["apiKey", "model", "models", "theme"]));
export const savedStore = createStore("bil.lagret", [], () => (read("bs.favorites") || []).map(String).filter(isId));
export const notesStore = createStore("bil.notater", {}, () => Object.fromEntries(Object.entries(read("bs.notes") || {}).filter(([k, v]) => isId(k) && v?.note).map(([k, v]) => [k, v.note])));
export const profileStore = createStore("bil.profil", DEFAULT_PROFILE, () => pick(read("bs.profile"), Object.keys(DEFAULT_PROFILE)));
export const costsStore = createStore("bil.kostnader", DEFAULT_COSTS, () => pick(read("bs.assumptions"), Object.keys(DEFAULT_COSTS)));
export const chatStore = createStore("bil.chat", { msgs: [], contents: [] });
export const votesStore = createStore("bil.stemmer", {}); // { finnkode: "ja" | "kanskje" | "nei" }
export const sharedStore = createStore("bil.felles", { code: "", slot: "", name: "" });
export const compareStore = createStore("bil.sammenlign", []);
export const questionsStore = createStore("bil.sporsmal", {});
export const checkStore = createStore("bil.sjekk", {}); // { finnkode: [punkter som er krysset av] }
export const routeStore = createStore("bil.rute", { from: "stavanger", back: true, off: [], order: [] });
export const searchesStore = createStore("bil.sok", []); // [{ key, f, seen: { finnkode: pris }, at, news: { since, ids } }]
export const hiddenStore = createStore("bil.skjult", []);
export const baseStore = createStore("bil.lagretpris", {}); // { finnkode: { p, seen } }
export const budgetStore = createStore("bil.budsjett", 250000);

// Ingenting er valgt fra start
export const NO_FILTER = { fy: [], mk: [], md: [], fu: [], g: "", bo: [], awd: false, sg: "", minP: 0, maxP: 0, minY: 0, maxY: 0, maxKm: 0, minR: 0, from: "", maxDist: 0, level: "", onlyNew: false, onlyCut: false, q: "", sort: "nyest" };
export const filtersStore = createStore("bil.filter", NO_FILTER);
/** Valgene uten det som er tomt. Dette er koden som limes inn som SOK på GitHub. */
export const filterCode = f => Object.fromEntries(Object.entries(f).filter(([k, v]) => !["sort", "onlyNew", "onlyCut"].includes(k) && (Array.isArray(v) ? v.length : v)));

export function useStore(store) {
  return [useSyncExternalStore(store.subscribe, store.get, store.get), store.set];
}
