import { useMemo, useState } from "react";
import { useApp } from "../lib/data.js";
import { FUEL, FUELS, median } from "../lib/logic.js";
import { forBudget } from "../lib/more.js";
import { NO_FILTER, budgetStore, useStore } from "../lib/store.js";
import { kr, num, today } from "../lib/format.js";
import { Choice } from "./ui.jsx";
import { TimeChart } from "./Charts.jsx";

const COLOR = { el: "var(--s1)", bensin: "var(--s2)", diesel: "var(--s3)", hybrid: "var(--s4)", ladbar: "var(--s5)" };
const COLS = [["name", "Modell"], ["n", "Til salgs"], ["p", "Pris"], ["y", "Årsmodell"], ["km", "Km"], ["cheap", "Billige nå"]];

function ByYear({ name, list, show }) {
  const groups = Object.entries(FUELS).map(([k, [t, codes]]) => [k, t, list.filter(c => codes.includes(c.fu))]).sort((a, b) => b[2].length - a[2].length).slice(0, 3).filter(g => g[2].length >= 5);
  const now = +today().slice(0, 4), ys = list.map(c => c.y), from = Math.max(Math.min(...ys), now - 20), to = Math.max(...ys);
  const years = Array.from({ length: Math.max(1, to - from + 1) }, (_, i) => from + i);
  const at = (l, y) => { const v = l.filter(c => c.y === y); return v.length >= 5 ? median(v.map(c => c.p)) : null; };
  return (
    <section className="seksjon" id="modell"><header className="seksjon-topp"><h2>{name}</h2><button type="button" className="lenke" onClick={show}>Se bilene</button></header>
      <TimeChart title="Pris etter årsmodell" note="Median av annonsepris. Årsmodeller med under fem biler er grå." labels={years.map(String)} series={groups.map(([k, t, l]) => ({ id: k, label: t, color: COLOR[k], values: years.map(y => at(l, y)) }))} format={(v, ax) => (ax ? `${num(v / 1000)}k` : kr(v))} zero gapLabel="for få" height={280} />
    </section>);
}

function Budget({ fu }) {
  const { cars, setFilters, go } = useApp();
  const [budget, setBudget] = useStore(budgetStore);
  const [drag, setDrag] = useState(null);
  const [text, setText] = useState(null);
  const rows = useMemo(() => forBudget(cars, budget, fu && FUELS[fu][1]), [cars, budget, fu]);
  const set = v => { setBudget(Math.min(2e6, Math.max(20000, v))); setDrag(null); };
  const shown = drag ?? budget;
  return (
    <section className="seksjon"><header className="seksjon-topp"><h2>Hva får du for pengene?</h2></header>
      <p>Den nyeste typiske bilen for hver modell når prisen er mellom {kr(Math.round(shown * 0.85 / 1000) * 1000)} og {kr(shown)}.</p>
      <div className="budsjett"><input type="range" min="30000" max="800000" step="10000" value={shown} aria-label="Beløp" onChange={e => { setText(null); setDrag(+e.target.value); }} onPointerUp={e => set(+e.target.value)} onKeyUp={e => set(+e.target.value)} />
        <label>Beløp<input inputMode="numeric" value={text ?? num(shown)} onChange={e => setText(e.target.value)} onBlur={() => { const v = +String(text ?? "").replace(/\D/g, ""); if (v) set(v < 2000 ? v * 1000 : v); setText(null); }} onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()} /></label></div>
      {!rows.length ? <p className="tom">Ingen modeller har minst fem biler i denne prisklassen.</p> : (
        <div className="rulle"><table className="tabell"><thead><tr><th>Modell</th><th>Drivstoff</th><th className="h">Typisk årsmodell</th><th className="h">Typisk km</th><th className="h">Biler bak tallet</th></tr></thead>
          <tbody>{rows.slice(0, 15).map(r => <tr key={r.key}><td><button type="button" className="lenke" onClick={() => { setFilters({ ...NO_FILTER, mk: [r.mk], md: [`${r.mk}|${r.md}`], minP: Math.round(budget * 0.85), maxP: budget, sort: "billigst" }); go("biler"); }}>{r.name}</button></td><td>{FUEL[r.fu]}</td><td className="h">{r.y}</td><td className="h">{num(Math.round(r.km / 1000) * 1000)}</td><td className="h">{num(r.n)}</td></tr>)}</tbody></table></div>)}
      <p className="fotnote">Viser de 15 modellene der du får nyest bil. Modeller med under fem biler i prisklassen er ikke med.</p>
    </section>);
}

export default function Models() {
  const { cars, setFilters, go } = useApp();
  const [fu, setFu] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(["n", -1]);
  const [sel, setSel] = useState(null);
  const [n, setN] = useState(25);
  const all = useMemo(() => {
    const m = new Map();
    for (const c of cars) {
      if (c.ex || c.level?.sus || !c.md || (fu && !FUELS[fu][1].includes(c.fu))) continue;
      const k = `${c.mk}|${c.md}`;
      if (!m.has(k)) m.set(k, { key: k, mk: c.mk, name: c.name, list: [] });
      m.get(k).list.push(c);
    }
    return [...m.values()].filter(r => r.list.length >= 5).map(r => ({ ...r, n: r.list.length, p: median(r.list.map(c => c.p)), y: Math.round(median(r.list.map(c => c.y))), km: median(r.list.map(c => c.km)), cheap: r.list.filter(c => c.level?.lvl === "billig").length }));
  }, [cars, fu]);
  const [k, dir] = sort, words = q.trim().toLowerCase().split(/\s+/);
  const list = all.filter(r => words.every(w => r.name.toLowerCase().includes(w))).sort((a, b) => (k === "name" ? a.name.localeCompare(b.name, "nb", { numeric: true }) * dir : ((a[k] ?? 0) - (b[k] ?? 0)) * dir || b.n - a.n));
  const pick = all.find(r => r.key === sel) || [...all].sort((a, b) => b.n - a.n)[0], max = Math.max(1, ...list.map(r => r.n));
  const show = r => { setFilters({ ...NO_FILTER, mk: [r.mk], md: [r.key], fu: fu ? [fu] : [], sort: "billigst" }); go("biler"); };
  return (
    <div className="side">
      <h1 className="tittel">Modellene</h1>
      <p className="ingress">Hva hver modell koster nå, og hvordan prisen faller med alderen. Trykk på en modell for å se den.</p>
      <div className="sok"><Choice label="Drivstoff" options={Object.entries(FUELS).map(([f, [t]]) => [f, t])} all="Alle" value={fu} onChange={setFu} />
        <div className="rad felter"><label>Søk etter modell<input type="search" value={q} placeholder="Golf, Model Y …" onChange={e => { setQ(e.target.value); setN(25); }} /></label></div></div>
      {pick && <ByYear name={pick.name} list={pick.list} show={() => show(pick)} />}
      <div className="rulle seksjon"><table className="tabell"><thead><tr>{COLS.map(([c, t]) => <th key={c} className={c === "name" ? "" : "h"} aria-sort={k === c ? (dir > 0 ? "ascending" : "descending") : undefined}><button type="button" onClick={() => setSort([c, k === c ? -dir : c === "name" || c === "p" ? 1 : -1])}>{t}{k === c ? (dir > 0 ? " ↑" : " ↓") : ""}</button></th>)}</tr></thead>
        <tbody>{list.slice(0, n).map(r => <tr key={r.key} className={r === pick ? "valgt" : ""}><td><button type="button" className="lenke" onClick={() => { setSel(r.key); requestAnimationFrame(() => document.getElementById("modell")?.scrollIntoView({ block: "start" })); }}>{r.name}</button></td><td className="h soyle"><i style={{ width: `${(r.n / max) * 60}%` }} /><span>{num(r.n)}</span></td><td className="h">{kr(r.p)}</td><td className="h">{r.y}</td><td className="h">{num(r.km)}</td><td className="h">{num(r.cheap)}</td></tr>)}</tbody></table></div>
      {!list.length && <p className="tom">Ingen modeller med minst fem biler passer med søket.</p>}
      {list.length > n && <button type="button" className="knapp midt" onClick={() => setN(x => x + 50)}>Vis flere av {num(list.length)} modeller</button>}
      <p className="fotnote">Pris, årsmodell og kilometer er medianer. Auksjoner, nye biler, leasing og biler med skade er holdt utenfor.</p>
      <Budget fu={fu} />
    </div>
  );
}
