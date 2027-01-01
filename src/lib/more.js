// Logikk for sammenligning, forhandling, budsjett og felles liste. Ren og testbar.
import { addDays, date, daysBetween } from "./format.js";
import { lastCut, median, peers } from "./logic.js";

/** Beste verdi i en rad. Markeres bare når minst to har verdi og de ikke er like. */
export function best(values, dir) {
  const v = values.filter(x => typeof x === "number" && Number.isFinite(x));
  if (!dir || v.length < 2 || Math.min(...v) === Math.max(...v)) return null;
  return dir < 0 ? Math.min(...v) : Math.max(...v);
}

/** Dager ute, regnet fra første annonse når bilen er lagt ut på nytt. */
export const daysOut = (c, today) => { const p = c.relist?.pub || c.pub; return p ? Math.max(0, daysBetween(p, today)) : null; };

/** Hvor lenge annonser for samme modell og drivstoff ligger ute. Borte annonser når vi har minst fem, ellers lignende biler som ligger ute nå. */
export function pace(c, cars, gone, today) {
  const g = (gone || []).filter(x => x.mk === c.mk && x.md === c.md && x.fu === c.fu && x.days != null && x.id !== c.id);
  if (g.length >= 5) return { kind: "borte", days: median(g.map(x => x.days)), n: g.length };
  const p = peers(c, cars);
  return p.length >= 5 ? { kind: "ute", days: median(p.map(x => daysOut(x, today))), n: p.length } : null;
}

const p1 = v => String(Math.round(Math.abs(v) * 1000) / 10).replace(".", ",");
export function bargaining(c, det, cars, gone, today) {
  if (c.ex || c.status) return null;
  const days = daysOut(c, today), pc = pace(c, cars, gone, today), cut = lastCut(c), why = [];
  let score = 0;
  const add = (p, text) => { score += p; why.push({ p, text }); };
  if (days != null) {
    const since = c.relist ? ", regnet fra første annonse" : "", d = `${days} ${days === 1 ? "dag" : "dager"}`, m = pc && Math.round(pc.days);
    if (pc?.kind === "borte") add(days > Math.max(60, m * 2.5) ? 2 : days > Math.max(30, m * 1.5) ? 1 : days <= 7 ? -1 : 0, `Ute i ${d}${since}. Halvparten av de ${pc.n} siste annonsene for samme modell var borte innen ${m} dager.`);
    else if (pc) add(days > Math.max(90, m * 2) ? 2 : days > Math.max(30, m * 1.3) ? 1 : days <= 7 ? -1 : 0, `Ute i ${d}${since}. Halvparten av de ${pc.n} lignende bilene har ligget ute i ${m} dager eller mer.`);
    else add(days > 90 ? 2 : days > 45 ? 1 : days <= 7 ? -1 : 0, `Ute i ${d}${since}. For få lignende biler til å si hva som er vanlig.`);
  }
  if (cut) add(1, `Satt ned ${p1(cut.drop)} % ${date(cut.date)}`.replace(/\.?$/, "."));
  if (c.relist) add(1, "Lagt ut på nytt etter at forrige annonse forsvant.");
  if (c.level?.lvl === "dyr") add(1, `Priset ${Math.round(c.level.diff * 100)} % over lignende biler.`);
  if (c.level?.lvl === "billig") add(-1, `Allerede ${Math.round(-c.level.diff * 100)} % under lignende biler, så flere kan være interessert.`);
  if (det?.eu) { const left = daysBetween(today, det.eu); if (left < 0) add(1, `Fristen for EU-kontroll gikk ut ${date(det.eu)}`.replace(/\.?$/, ".")); else if (left <= 120) add(1, `EU-kontrollen må tas innen ${date(det.eu)}`.replace(/\.?$/, ".")); }
  if (det?.ord?.includes("rust")) add(1, "Annonsen nevner rust.");
  if (det?.ord?.includes("varsellampe")) add(1, "Annonsen nevner varsellampe eller feilmelding.");
  return { room: score >= 3 ? "godt" : score >= 1 ? "noe" : "lite", score, why, days, pace: pc };
}

/** Hva beløpet gir: modeller med minst fem biler til 85–100 % av beløpet, nyeste årsmodell først. */
export function forBudget(cars, budget, fuels) {
  const m = new Map();
  for (const c of cars) {
    if (c.ex || c.level?.sus || !(c.p <= budget && c.p >= budget * 0.85) || (fuels && !fuels.includes(c.fu))) continue;
    const k = `${c.mk}|${c.md}|${c.fu}`;
    if (!m.has(k)) m.set(k, { key: k, mk: c.mk, md: c.md, fu: c.fu, name: c.name, list: [] });
    m.get(k).list.push(c);
  }
  return [...m.values()].filter(r => r.list.length >= 5).map(r => ({ ...r, n: r.list.length, y: Math.round(median(r.list.map(c => c.y))), km: median(r.list.map(c => c.km)) })).sort((a, b) => b.y - a.y || a.km - b.km || b.n - a.n);
}

/** Utgaven kommer søndag og dekker de sju hele dagene før (søndag til lørdag). */
export const latestIssue = today => addDays(today, -new Date(`${today}T00:00:00Z`).getUTCDay());

export const VOTES = { ja: "Ja", kanskje: "Kanskje", nei: "Nei" };
/** Grupperer alle biler minst én har stemt på eller lagret. */
export function agree(mine, theirs, saved, theirSaved) {
  const g = { enige: [], uenige: [], venter: [], nei: [] };
  for (const id of new Set([...saved, ...theirSaved, ...Object.keys(mine), ...Object.keys(theirs)])) {
    const a = mine[id], b = theirs[id];
    if (!a || !b) g[(a || b) === "nei" ? "nei" : "venter"].push(id);
    else if (a === "nei" && b === "nei") g.nei.push(id);
    else if (a === b || (a !== "nei" && b !== "nei")) g.enige.push(id);
    else g.uenige.push(id);
  }
  g.enige.sort((x, y) => (mine[y] === "ja") + (theirs[y] === "ja") - (mine[x] === "ja") - (theirs[x] === "ja"));
  return g;
}
