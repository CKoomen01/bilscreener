import { useMemo, useState } from "react";
import { useApp, useDet } from "../lib/data.js";
import { BODY, FUEL, GEAR, SELLER, WD, lastCut } from "../lib/logic.js";
import { runningCost } from "../lib/kost.js";
import { bargaining, best, daysOut } from "../lib/more.js";
import { costsStore, profileStore, useStore } from "../lib/store.js";
import { dateY, kr, num, pct, plural, today } from "../lib/format.js";
import { CarImg, Level, Toggle, place } from "./ui.jsx";
import { Vote } from "./Extras.jsx";
import { ListTabs } from "./Saved.jsx";

// [navn, verdi(bil, fakta, kostnad), visning, retning]. Retning: -1 lavest er best, 1 høyest er best, 0 ikke bedre eller dårligere
const ROWS = [
  ["Pris", c => c.p, kr, -1],
  ["Mot lignende biler", c => (c.level?.lvl ? c.level.diff : null), (v, c) => <Level c={c} />, -1],
  ["Årsmodell", c => c.y, String, 1],
  ["Kilometer", c => c.km, num, -1],
  ["Bruk per måned", (c, d, k) => k && Math.round(k.month / 50) * 50, kr, -1],
  ["Bruk per km", (c, d, k) => k && Math.round(k.perKm * 100) / 100, v => `${v.toLocaleString("nb-NO", { minimumFractionDigits: 2 })} kr`, -1],
  ["Drivstoff", c => FUEL[c.fu], String, 0],
  ["Girkasse", c => GEAR[c.g], String, 0],
  ["Hjuldrift", c => WD[c.wd], String, 0],
  ["Karosseri", c => BODY[c.bo], String, 0],
  ["Effekt", (c, d) => d?.hk, v => `${v} hk`, 0],
  ["Rekkevidde", c => c.r, v => `${num(v)} km`, 1],
  ["Tilhengervekt", (c, d) => d?.trailer, v => `${num(v)} kg`, 1],
  ["Bagasjerom", (c, d) => d?.boot, v => `${num(v)} liter`, 1],
  ["Eiere", (c, d) => d?.owners, String, -1],
  ["Neste EU-kontroll", (c, d) => d?.eu, dateY, 0],
  ["Garanti", c => c.w, v => `${v} måneder`, 1],
  ["Omregistrering", (c, d) => d?.omreg, kr, -1],
  ["Selger", c => c.org || SELLER[c.sg], String, 0],
  ["Sted", place, String, 0],
  ["Dager ute", c => (c.status ? null : daysOut(c, today())), num, 0],
  ["Satt ned", c => lastCut(c)?.drop, v => pct(v, 1), 0],
  ["Nevnt i annonsen", (c, d) => d?.ord?.join(", "), String, 0],
];

export default function Compare() {
  const { compare, setCompare, byId, cars, gone, market, saved, open, go, notes } = useApp();
  const [P] = useStore(profileStore);
  const [C] = useStore(costsStore);
  const [diff, setDiff] = useState(false);
  const list = compare.map(id => byId.get(id)).filter(Boolean), det = useDet(list.map(c => c.id));
  const rest = saved.filter(id => byId.has(id) && !compare.includes(id));
  const room = useMemo(() => list.map(c => bargaining(c, det[c.id], cars, gone, today())), [compare, det, cars, gone]);
  const cost = list.map(c => runningCost(c, det[c.id], P, C, market, +today().slice(0, 4)));
  const rows = ROWS.map(([name, get, show, dir]) => { const vals = list.map((c, i) => get(c, det[c.id], cost[i])); return { name, vals, show, top: best(vals, dir), same: new Set(vals.map(v => JSON.stringify(v ?? null))).size < 2 }; });
  return (
    <div className="side">
      <ListTabs at="sammenlign" />
      <h1 className="tittel">Side om side</h1>
      {!list.length ? <p className="ingress">Legg til så mange biler du vil med knappen «Sammenlign» på en bil.</p> : <p className="ingress">{plural(list.length, "bil", "biler")}. Den beste verdien i hver rad er merket.</p>}
      <div className="knapper">
        {rest.length > 0 && <button type="button" className="knapp" onClick={() => setCompare(c => [...c, ...rest])}>Legg til {plural(rest.length, "lagret bil", "lagrede biler")}</button>}
        <button type="button" className="knapp lys" onClick={() => go("biler")}>Finn flere</button>
        {list.length > 0 && <button type="button" className="lenke" onClick={() => setCompare([])}>Tøm listen</button>}
        {list.length > 1 && <Toggle on={diff} set={setDiff}>Bare det som er ulikt</Toggle>}
      </div>
      {list.length > 0 && (
        <div className="rulle"><table className="tabell side-om-side">
          <thead><tr><td />{list.map(c => <th key={c.id} scope="col"><div className="sammen-bilde"><CarImg c={c} /><button type="button" aria-label={`Fjern ${c.name}`} onClick={() => setCompare(l => l.filter(x => x !== c.id))}>×</button></div><button type="button" className="sammen-navn" onClick={() => open(c.id)}>{c.name}</button>{c.status && <small className="dempet">Borte fra Finn</small>}</th>)}</tr></thead>
          <tbody>
            {rows.filter(r => !diff || !r.same).map(r => <tr key={r.name}><th scope="row">{r.name}</th>{r.vals.map((v, i) => <td key={list[i].id} className={r.top != null && v === r.top ? "best" : ""}>{v == null || v === "" ? "–" : r.show(v, list[i])}{r.top != null && v === r.top && <span className="sr"> (best)</span>}</td>)}</tr>)}
            <tr><th scope="row">Forhandlingsrom</th>{room.map((b, i) => <td key={list[i].id}>{b ? { godt: "Godt", noe: "Noe", lite: "Lite" }[b.room] : "–"}</td>)}</tr>
            <tr><th scope="row">Din mening</th>{list.map(c => <td key={c.id}><Vote id={c.id} /></td>)}</tr>
            {list.some(c => notes[c.id]) && <tr><th scope="row">Notat</th>{list.map(c => <td key={c.id}>{notes[c.id] || "–"}</td>)}</tr>}
          </tbody></table></div>)}
      {list.length > 0 && <p className="fotnote">Strek betyr at annonsen ikke oppgir det, ikke at bilen mangler det. Bruk er regnet av kjøreprofilen din.</p>}
    </div>
  );
}
