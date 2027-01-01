// Visningsrute: rekkefølge ut fra luftlinje, og lenke til Google Maps som regner ut veien.
import { PLACES, distKm } from "./logic.js";

export const MAX_STOPS = 9; // Google Maps tar høyst ni mellomstopp i en lenke
const km = (a, b) => distKm(a.lat, a.lon, b.lat, b.lon);
export const start = k => PLACES[k] && { name: PLACES[k][0], lat: PLACES[k][1], lon: PLACES[k][2] };
export function length(from, stops, back) {
  const path = [from, ...stops, ...(back ? [from] : [])];
  return path.slice(1).reduce((s, p, i) => s + km(path[i], p), 0);
}
/** Korteste rekkefølge i luftlinje. Prøver alle opp til sju stopp, ellers nærmeste nabo og bytting. */
export function plan(from, stops, back) {
  if (stops.length < 2) return [...stops];
  if (stops.length <= 7) {
    let best = null, min = Infinity;
    const go = (path, rest, d) => {
      if (d >= min) return;
      if (!rest.length) { const t = d + (back ? km(path.at(-1), from) : 0); if (t < min) { min = t; best = path; } return; }
      for (const s of rest) go([...path, s], rest.filter(x => x !== s), d + km(path.at(-1) || from, s));
    };
    go([], stops, 0);
    return best;
  }
  let rest = [...stops], r = [];
  while (rest.length) { const p = r.at(-1) || from, n = rest.reduce((a, b) => (km(p, b) < km(p, a) ? b : a)); r.push(n); rest = rest.filter(x => x !== n); }
  for (let on = true; on;) {
    on = false;
    for (let i = 0; i < r.length - 1; i++) for (let j = i + 1; j < r.length; j++) {
      const t = [...r.slice(0, i), ...r.slice(i, j + 1).reverse(), ...r.slice(j + 1)];
      if (length(from, t, back) < length(from, r, back) - 1e-6) { r = t; on = true; }
    }
  }
  return r;
}
export function mapsUrl(from, stops, back) {
  const at = p => `${p.lat},${p.lon}`, end = back ? from : stops.at(-1), via = back ? stops : stops.slice(0, -1);
  const q = new URLSearchParams({ api: "1", origin: at(from), destination: at(end), travelmode: "driving" });
  if (via.length) q.set("waypoints", via.map(at).join("|"));
  return `https://www.google.com/maps/dir/?${q}`;
}
