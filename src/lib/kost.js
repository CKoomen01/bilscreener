// Hva bilen koster å bruke med din kjøring. Brukes aldri i prisvurderingen.
import { median } from "./logic.js";

// Reelt forbruk gjennom året for vanlige modeller: kWh/100 km for elbil, l/100 km ellers
const KNOWN = [
  [/tesla.*model ?3/, 16.5], [/tesla.*model ?y/, 18], [/tesla.*model ?s/, 20.5], [/tesla.*model ?x/, 23.5], [/volkswagen.*id\.?\s?3/, 17.5], [/volkswagen.*id\.?\s?4/, 19.5], [/volkswagen.*id\.?\s?5/, 19], [/volkswagen.*id\.?\s?7/, 18.5],
  [/volkswagen.*id\.?\s?buzz/, 23], [/volkswagen.*e-?golf/, 16], [/volkswagen.*e-?up/, 14.5], [/skoda.*enyaq/, 19.5], [/skoda.*elroq/, 18], [/audi.*q4/, 19.5], [/audi.*e-?tron gt/, 22], [/audi.*e-?tron/, 25], [/nissan.*leaf/, 17], [/nissan.*ariya/, 19.5],
  [/hyundai.*ioniq ?5/, 19.5], [/hyundai.*ioniq ?6/, 16.5], [/hyundai.*ioniq/, 14.5], [/hyundai.*kona/, 16.5], [/kia.*niro/, 17], [/kia.*ev ?6/, 19.5], [/kia.*ev ?9/, 23], [/kia.*ev ?3/, 17], [/kia.*soul/, 17], [/polestar.*2/, 19], [/polestar.*3/, 23], [/polestar.*4/, 20.5],
  [/volvo.*ex ?30/, 17], [/volvo.*(xc40|ex40|c40)/, 21], [/volvo.*ex ?90/, 24], [/bmw.*\bi3\b/, 15], [/bmw.*ix3/, 19.5], [/bmw.*\bi4\b/, 18], [/bmw.*ix1/, 18.5], [/bmw.*\bix\b/, 22], [/mercedes.*eqc/, 24], [/mercedes.*eqa/, 18.5], [/mercedes.*eqb/, 19.5], [/mercedes.*eqe/, 20],
  [/renault.*zoe/, 16], [/mg.*\b4\b|mg.*mg4/, 17.5], [/mg.*zs/, 19], [/mg.*marvel/, 21], [/byd.*atto/, 18], [/byd.*sealion|byd.*tang/, 21], [/byd.*seal/, 17.5], [/byd.*dolphin/, 16], [/ford.*mach-?e/, 20], [/ford.*explorer/, 18.5], [/toyota.*bz ?4x/, 19], [/subaru.*solterra/, 19.5],
  [/peugeot.*2008/, 17.5], [/peugeot.*208/, 16], [/fiat.*500/, 15], [/opel.*corsa/, 16], [/cupra.*born/, 17.5], [/xpeng.*g ?6/, 18.5],
];
const KNOWN_HYBRID = [[/toyota.*yaris/, 4.6], [/toyota.*corolla/, 5], [/toyota.*prius/, 4.7], [/toyota.*c-?hr/, 5.4], [/toyota.*rav ?4/, 6.3], [/toyota.*auris/, 5.2], [/lexus.*(ux|nx)/, 6.4], [/honda.*jazz/, 4.9]];
const find = (list, c) => list.find(([re]) => re.test(c.name.toLowerCase()))?.[1];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const WEIGHT = { S: 1750, V: 1550, Se: 1500, F: 1650, P: 2100, Ka: 1700, K5: 1300, K3: 1150 };

/** Satser fra 1. januar 2027: strømstøtte 90 % over 79 øre uten mva, Norgespris 56,25 øre med mva. */
export function energy(market, P, C) {
  const last = k => market?.fuel?.[k]?.at(-1);
  const spot = C.spot ?? market?.power?.[P.zone]?.avg30 ?? null;
  const home = P.tariff === "norgespris" ? 0.5625 + C.grid : spot == null ? null : spot * 1.25 - Math.max(0, spot - 0.79) * 0.9 * 1.25 + C.grid;
  const share = P.homeCharge ? clamp(P.homeShare, 0, 100) / 100 : 0;
  return { bensin: C.bensin ?? last("bensin")?.[1] ?? null, diesel: C.diesel ?? last("diesel")?.[1] ?? null, month: last("bensin")?.[0], spot, home, kwh: share && home == null ? null : (home || 0) * 1.1 * share + C.fastCharge * (1 - share) };
}

/** Anslått forbruk per 100 km: { l, kwh, known } */
export function consumption(c, det, P, year) {
  const ev = c.fu === "E", phev = c.fu === "PB" || c.fu === "PD", hyb = c.fu === "HB" || c.fu === "HD", dies = ["D", "HD", "PD"].includes(c.fu), hw = P.highway / 100;
  const kg = det?.kg > 600 ? det.kg : (WEIGHT[c.bo] || 1500) + (ev ? 330 : phev ? 250 : 0) + (c.wd === "4" ? 90 : 0), hk = det?.hk || (ev ? 200 : 140);
  if (ev) { const k = find(KNOWN, c); return { l: 0, kwh: (k || 6.5 + 0.0068 * kg + (c.bo === "S" ? 1 : 0)) * (1 + 0.16 * (hw - 0.5)), known: !!k }; }
  const base = (2.2 + 0.0024 * kg + 0.006 * hk) * (year - c.y > 15 ? 1.1 : 1) * (c.wd === "4" ? 1.05 : 1) * (1 + 0.12 * (0.5 - hw));
  if (phev) { const e = P.homeCharge ? clamp(0.75 - 0.55 * hw, 0.15, 0.7) : 0.08; return { l: base * 1.05 * (dies ? 0.85 : 1) * (1 - e), kwh: 21 * e, known: false }; }
  const k = hyb && find(KNOWN_HYBRID, c);
  return { l: k ? k * (1 + 0.1 * (0.5 - hw)) : base * (dies ? 0.84 : 1) * (hyb ? 0.74 + 0.12 * hw : 1), kwh: 0, known: !!k };
}

/** Kostnad per år, post for post. null når energiprisen mangler. */
export function runningCost(c, det, P, C, market, year) {
  if (c.fu === "H2" || c.fu === "A" || !c.p) return null;
  const E = energy(market, P, C), use = consumption(c, det, P, year), ev = c.fu === "E", age = Math.max(0, year - c.y), km = P.kmYear;
  const fuel = ["D", "HD", "PD"].includes(c.fu) ? E.diesel : E.bensin;
  if ((use.l && fuel == null) || (use.kwh && E.kwh == null)) return null;
  const base = ev ? 2500 : c.fu[0] === "P" ? 5000 : c.fu[0] === "H" ? 4000 : c.fu === "D" ? 5500 : 4500;
  const rows = [
    ["Drivstoff og strøm", (km / 100) * (use.l * (fuel || 0) + use.kwh * (E.kwh || 0))],
    ["Turer Stavanger–Bergen, ferje og bom", P.sbTrips * 2 * (ev ? C.tripEl : C.tripFossil)],
    ["Bompenger i by", P.tollMonth * 12 * (ev ? C.tollEl : C.tollFossil)],
    ["Trafikkforsikringsavgift", ev ? 3343 : 2380],
    ["Forsikring", age > 15 || c.p < 40000 ? 3800 : Math.max(3000, C.insBase + (C.insPct / 100) * c.p)],
    ["Service", base * Math.min(2, 1 + 0.05 * age) * Math.sqrt(km / 15000)],
    ["Reparasjoner", 3000 * (1 + (c.km || 0) / 150000) * Math.min(2.5, 0.5 + age / 8)],
    ["Dekk og EU-kontroll", C.tiresKm * km * (ev ? 1.25 : 1) + (age >= 4 ? 600 : 0)],
  ].filter(([, v]) => v > 0).map(([k, v]) => [k, Math.round(v / 100) * 100]);
  const total = rows.reduce((s, [, v]) => s + v, 0);
  return { rows, total, month: total / 12, perKm: total / km, use, E };
}

/** Prisforskjellen mellom denne årsmodellen og året før, for samme modell, drivstoff og girkasse. Krever fem biler av hver. */
export function yearStep(c, cars) {
  const at = y => cars.filter(o => o.mk === c.mk && o.md === c.md && o.fu === c.fu && o.g === c.g && o.y === y && !o.ex && o.p).map(o => o.p);
  const a = at(c.y), b = at(c.y - 1);
  return a.length >= 5 && b.length >= 5 ? { diff: median(a) - median(b), n: a.length, m: b.length } : null;
}

/** Verdifall over tre år, lest av dagens annonsepriser for eldre årsmodeller av samme modell. null når det er under fem biler av en av dem. */
export function depreciation(c, cars) {
  if (c.ex || c.level?.sus || !c.p || !c.md || !c.g) return null;
  const at = y => cars.filter(o => o.mk === c.mk && o.md === c.md && o.fu === c.fu && o.g === c.g && o.y === y && !o.ex && !o.status && !o.level?.sus && o.p);
  const a = at(c.y);
  if (a.length < 5) return null;
  for (const gap of [3, 2, 4]) {
    const b = at(c.y - gap);
    if (b.length < 5) continue;
    const ratio = Math.min(1, (median(b.map(o => o.p)) / median(a.map(o => o.p))) ** (3 / gap)), km = l => median(l.map(o => o.km).filter(v => v != null));
    return { loss: c.p * (1 - ratio), ratio, gap, year: c.y - gap, n: a.length, m: b.length, kmGap: ((km(b) - km(a)) * 3) / gap };
  }
  return null;
}

/** Annuitetslån: terminbeløp, renter de første månedene og restgjeld. Gebyrer er ikke med. */
export function loan(price, P, months = 36) {
  const debt = price * (1 - P.equity / 100), n = Math.round(P.years * 12), r = P.rate / 1200;
  if (!P.loan || debt <= 0 || n < 1) return null;
  const pay = r ? (debt * r) / (1 - (1 + r) ** -n) : debt / n;
  let left = debt, interest = 0;
  for (let i = 0; i < Math.min(months, n); i++) { const x = left * r; interest += x; left -= pay - x; }
  return { debt, pay, interest, left: Math.max(0, left) };
}

/** Hva bilen koster å eie i tre år: bruk, verdifall og renter. Avdrag er ikke en kostnad, for de betaler ned på bilen. */
export function owning(c, cost, cars, P) {
  const d = depreciation(c, cars), l = loan(c.p, P);
  if (!cost || !d) return { d, l, total: null };
  const total = cost.total * 3 + d.loss + (l?.interest || 0);
  return { d, l, total, month: total / 36 };
}
