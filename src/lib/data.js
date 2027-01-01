import { createContext, useContext, useEffect, useState } from "react";
import { decode } from "./logic.js";

const get = async name => {
  const r = await fetch(`./data/${name}.json`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r.json();
};

/** Bilene lastes først. Borte, utvikling, uker og marked kommer etter, og siden virker uten dem. */
export function useData() {
  const [d, setD] = useState({ cars: null, meta: null, gone: null, trends: null, market: null, weeks: null, error: null });
  useEffect(() => {
    const put = patch => setD(s => ({ ...s, ...patch }));
    Promise.all([get("cars"), get("meta")]).then(([cars, meta]) => put({ cars: decode(cars), meta })).catch(e => put({ error: String(e.message || e) }));
    get("gone").then(g => put({ gone: decode(g) })).catch(() => put({ gone: [] }));
    get("weeks").then(weeks => put({ weeks })).catch(() => put({ weeks: [] }));
    get("trends").then(trends => put({ trends })).catch(() => put({ trends: { dates: [], series: {} } }));
    get("market").then(market => put({ market })).catch(() => put({ market: {} }));
  }, []);
  return d;
}

// Utstyr, motor og EU-kontroll ligger i 100 små filer og hentes når en bil åpnes
const shards = new Map();
export function loadDet(id) {
  const k = id.slice(-2);
  if (!shards.has(k)) shards.set(k, get(`det/${k}`).catch(() => { shards.delete(k); return {}; }));
  return shards.get(k).then(s => s[id] || null);
}
/** { finnkode: fakta | null }. Mangler nøkkelen, er filen ikke hentet ennå. */
export function useDet(ids) {
  const [det, setDet] = useState({});
  const key = ids.join();
  useEffect(() => {
    let on = true;
    Promise.all(ids.map(i => loadDet(i).then(v => [i, v]))).then(l => on && setDet(Object.fromEntries(l)));
    return () => { on = false; };
  }, [key]);
  return det;
}

export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);
