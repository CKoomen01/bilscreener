// Ren logikk uten React, slik at den kan testes med node --test.
import { daysBetween } from "./format.js";

// Samme rekkefølge som FYLKER i scripts/finn.py: datafilene viser til plassen i listen
export const FYLKER = ["Rogaland", "Agder", "Vestland", "Oslo", "Akershus", "Østfold", "Buskerud", "Vestfold", "Telemark", "Innlandet"];
export const FUEL = { E: "Elektrisk", B: "Bensin", D: "Diesel", HB: "Hybrid bensin", HD: "Hybrid diesel", PB: "Ladbar bensin", PD: "Ladbar diesel", H2: "Hydrogen", A: "Ukjent drivstoff" };
export const FUELS = { el: ["Elektrisk", ["E"]], bensin: ["Bensin", ["B"]], diesel: ["Diesel", ["D"]], hybrid: ["Hybrid", ["HB", "HD"]], ladbar: ["Ladbar hybrid", ["PB", "PD"]] };
export const GEAR = { A: "Automat", M: "Manuell" };
export const BODY = { S: "SUV", V: "Stasjonsvogn", K5: "Kombi 5-dørs", K3: "Kombi 3-dørs", Se: "Sedan", F: "Flerbruksbil", C: "Coupé", Ca: "Cabriolet", P: "Pickup", Ka: "Kasse", A: "Annet" };
export const WD = { 4: "Firehjulsdrift", F: "Forhjulsdrift", R: "Bakhjulsdrift" };
export const SELLER = { P: "Privat", M: "Merkeforhandler", F: "Annen forhandler" };
export const LEVEL = { billig: "Billig", normal: "Normal", dyr: "Dyr" };
export const EX = { auksjon: "Auksjon", nybil: "Ny bil", leasing: "Leasing", skade: "Skade eller deler" };
export const MIN_LIKE = 5, LIMIT = 0.08;

// Steder å måle avstand fra
export const PLACES = { stavanger: ["Stavanger", 58.97, 5.733], haugesund: ["Haugesund", 59.413, 5.268], bergen: ["Bergen", 60.391, 5.322], kristiansand: ["Kristiansand", 58.146, 7.996], skien: ["Skien", 59.21, 9.61], tonsberg: ["Tønsberg", 59.267, 10.408], drammen: ["Drammen", 59.744, 10.205], oslo: ["Oslo", 59.913, 10.752], fredrikstad: ["Fredrikstad", 59.218, 10.93], hamar: ["Hamar", 60.795, 11.068], lillehammer: ["Lillehammer", 61.115, 10.466] };

const EPOCH = Date.UTC(2020, 0, 1), isoCache = new Map();
const iso = n => { if (n == null) return null; let s = isoCache.get(n); if (!s) isoCache.set(n, s = new Date(EPOCH + n * 864e5).toISOString().slice(0, 10)); return s; };
const IMG = "https://images.finncdn.no/dynamic/default/";

/** Gjør tabellen fra cars.json eller gone.json om til biler. */
export function decode({ cols, dict, rows }) {
  const at = Object.fromEntries(cols.map((c, i) => [c, i]));
  return rows.map(r => {
    const v = k => r[at[k]] ?? null, id = String(v("id")), d = k => (v(k) == null ? null : dict[k][v(k)]), img = v("img"), pub = iso(v("pub")), pr = v("pr"), rl = v("rl"), diff = v("diff");
    const c = { id, mk: d("mk"), md: d("md"), y: v("y"), km: v("km"), p: v("p"), fu: v("fu"), g: v("g"), bo: v("bo"), wd: v("wd"), fy: FYLKER[v("fy")], loc: d("loc"), lat: v("la"), lon: v("lo"), sg: v("sg"), org: d("org"), pub,
      img: img && `${IMG}${img.includes("/") ? img : `item/${id}/${img}`}`, level: { lvl: v("lvl"), med: v("med"), diff: diff == null ? null : diff / 1000, n: v("n") || 0, sus: !!v("sus") },
      ex: v("ex"), chk: !!v("chk"), w: v("w"), r: v("r"), prices: pr ? pr.map(([a, b]) => [iso(a), b]) : [[pub, v("p")]], relist: rl && { pub: iso(rl[0]), gone: iso(rl[1]), price: rl[2] }, also: (v("also") || []).map(String), miss: !!v("miss") };
    if (at.gd != null) { c.status = "borte"; c.gone = iso(v("gd")); c.days = v("days"); }
    c.name = `${c.mk} ${c.md || ""}`.trim();
    return c;
  });
}
export const imgUrl = c => (!c.img || c.img.startsWith("http") ? c.img : `${IMG}${c.img.includes("/") ? c.img : `item/${c.id}/${c.img}`}`);
export const finnUrl = c => `https://www.finn.no/mobility/item/${c.id}`;

export const median = a => {
  const s = a.filter(v => v != null && !Number.isNaN(v)).sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};

// ── Lignende biler. Samme regel som scripts/vurdering.py ─────────────────
const usable = c => !c.ex && !c.dup && !!c.mk && !!c.md && !!c.y && !!c.g && !!c.fu && c.fu !== "A" && c.km != null && !!c.p;
/** Lignende biler som ligger ute nå. Kriteriene utvides aldri. */
export function peers(c, cars) {
  if (!usable(c)) return [];
  const lo = c.km * 0.75, hi = c.km * 1.25;
  return cars.filter(o => o.mk === c.mk && o.md === c.md && o.id !== c.id && o.fu === c.fu && o.g === c.g && Math.abs(o.y - c.y) <= 1 && o.km >= lo && o.km <= hi && !o.status && usable(o));
}
export function levelOf(c, cars) {
  const p = peers(c, cars), n = p.length;
  if (n < MIN_LIKE) return { lvl: null, n };
  const med = median(p.map(o => o.p)), diff = Math.round((c.p / med - 1) * 1e9) / 1e9, sus = diff < -0.5;
  return { lvl: sus ? null : diff <= -LIMIT ? "billig" : diff >= LIMIT ? "dyr" : "normal", med, diff, n, sus };
}

// ── Pris ─────────────────────────────────────────────────────────────────
/** Siste prisnedsettelse: { from, to, drop, date } eller null */
export function lastCut(c) {
  const p = c.prices || [];
  for (let i = p.length - 1; i > 0; i--) if (p[i][1] < p[i - 1][1]) return { from: p[i - 1][1], to: p[i][1], drop: p[i][1] / p[i - 1][1] - 1, date: p[i][0] };
  return null;
}

// ── Avstand og filtre ────────────────────────────────────────────────────
export function distKm(la1, lo1, la2, lo2) {
  const r = Math.PI / 180, a = Math.sin(((la2 - la1) * r) / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
export const origin = f => PLACES[f.from]?.slice(1) || null;
export const distance = (c, f) => { const o = origin(f); return o && c.lat != null && c.lon != null ? distKm(o[0], o[1], c.lat, c.lon) : null; };

/** Rekkevidden til en elbil. Umulige tall, som 1 eller 131 000 km, regnes som ukjent. */
export const rangeOf = c => (c.fu === "E" && c.r >= 50 && c.r <= 1000 ? c.r : null);

/** Ukjent verdi passer aldri et valg om den verdien. Tomme valg begrenser ingenting. */
export function matches(c, f, today) {
  const q = (f.q || "").trim().toLowerCase();
  const inn = (l, v) => !l?.length || l.includes(v);
  if (!inn(f.fy, c.fy) || !inn(f.mk, c.mk) || !inn(f.md, `${c.mk}|${c.md}`) || !inn(f.bo, c.bo)) return false;
  if (f.fu?.length && !f.fu.some(k => FUELS[k]?.[1].includes(c.fu))) return false;
  if ((f.g && c.g !== f.g) || (f.awd && c.wd !== "4") || (f.sg && (f.sg === "P") !== (c.sg === "P"))) return false;
  if ((f.minP && !(c.p >= f.minP)) || (f.maxP && !(c.p <= f.maxP)) || (f.minY && !(c.y >= f.minY)) || (f.maxY && !(c.y <= f.maxY))) return false;
  if (f.maxKm && !(c.km != null && c.km <= f.maxKm)) return false;
  if (f.minR && !(rangeOf(c) >= f.minR)) return false;
  if (f.level && c.level?.lvl !== f.level) return false;
  if (f.maxDist && origin(f)) { const d = distance(c, f); if (d == null || d > f.maxDist) return false; }
  if (f.onlyNew && !(c.pub && daysBetween(c.pub, today) <= 7)) return false;
  if (f.onlyCut && !lastCut(c)) return false;
  return !q || q.split(/\s+/).every(w => `${c.mk} ${c.md} ${c.loc || ""} ${c.org || ""}`.toLowerCase().includes(w));
}
const last = v => (v == null || Number.isNaN(v) ? Infinity : v);
export function applyFilters(cars, f, today) {
  const key = {
    billigst: c => last(c.level?.lvl && !c.miss ? c.level.diff : null), pris: c => last(c.p), nyest: c => -Date.parse(c.pub || 0), km: c => last(c.km), aar: c => -(c.y || 0),
    kutt: c => last(lastCut(c)?.drop), lengst: c => last(Date.parse(c.relist?.pub || c.pub || "")), naermest: c => last(distance(c, f)),
  }[f.sort] || (c => -Date.parse(c.pub || 0));
  return cars.filter(c => matches(c, f, today)).map(c => [key(c), c]).sort((a, b) => (a[0] === b[0] ? Number(b[1].id) - Number(a[1].id) : a[0] < b[0] ? -1 : 1)).map(x => x[1]);
}

// Ukesummer (mandag som start). Uker uten en eneste dag med data blir null.
export function weekly(dates, values) {
  const weeks = [];
  dates.forEach((d, i) => {
    const t = new Date(`${d}T00:00:00Z`);
    t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
    const w = t.toISOString().slice(0, 10);
    if (weeks.at(-1)?.week !== w) weeks.push({ week: w, value: null, days: 0 });
    const cur = weeks.at(-1);
    if (values[i] != null) { cur.value = (cur.value || 0) + values[i]; cur.days++; }
  });
  return weeks;
}
