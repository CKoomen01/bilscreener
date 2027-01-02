import { useEffect, useMemo, useState } from "react";
import { useApp } from "../lib/data.js";
import { BODY, FUEL, FUELS, FYLKER, GEAR, LEVEL, PLACES, applyFilters, distance, matches, rangeOf } from "../lib/logic.js";
import { NO_FILTER } from "../lib/store.js";
import { MAX_HITS, count, folded, isHidden, searchKey } from "../lib/folg.js";
import { date, km, kr, num, plural, today } from "../lib/format.js";
import { CarCard, Choice, HideButton, Level, SaveButton, Toggle } from "./ui.jsx";
import MapView from "./MapView.jsx";

const SORT = [["nyest", "Nyest"], ["billigst", "Mest under lignende"], ["pris", "Lavest pris"], ["km", "Færrest km"], ["aar", "Nyeste årsmodell"], ["kutt", "Størst prisnedsettelse"], ["lengst", "Lengst ute"]];

/** Tallfelt som lagrer når du går ut av det, så listen ikke hopper for hvert siffer. */
function Num({ label, value, onChange, hint = "ingen", plain = false }) {
  const [t, setT] = useState(null);
  const done = () => { if (t != null) onChange(+t.replace(/\D/g, "")); setT(null); };
  return <label>{label}<input inputMode="numeric" value={t ?? (value ? (plain ? value : num(value)) : "")} placeholder={hint} onChange={e => setT(e.target.value)} onBlur={done} onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()} /></label>;
}

export default function Cars({ map }) {
  const { cars, shown, hidden, filters: f, setFilters, open, go, searches, saveSearch, dropSearch, onlyNews, setOnlyNews } = useApp();
  const [more, setMore] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [n, setN] = useState(24);
  const [view, setView] = useState("bilder");
  const set = patch => setFilters(s => ({ ...s, ...patch }));
  const all = useMemo(() => applyFilters(shown, f, today()), [shown, f]);
  const away = useMemo(() => { if (!hidden.length) return []; const h = new Set(hidden); return applyFilters(cars.filter(c => isHidden(c, h)), f, today()); }, [cars, hidden, f]);
  const key = searchKey(f), search = searches.find(s => s.key === key), news = search?.news, tags = news?.ids || {}, fresh = all.filter(c => tags[c.id]), n2 = count(Object.fromEntries(fresh.map(c => [c.id, tags[c.id]])));
  const list = showHidden && away.length ? away : onlyNews && fresh.length ? fresh : all;
  useEffect(() => { setN(24); setShowHidden(false); }, [f]);
  const extra = folded(f);
  const makes = useMemo(() => {
    const m = new Map();
    for (const c of cars) { if (!m.has(c.mk)) m.set(c.mk, { n: 0, md: new Map() }); const e = m.get(c.mk); e.n++; if (c.md) e.md.set(c.md, (e.md.get(c.md) || 0) + 1); }
    return m;
  }, [cars]);
  const mkList = useMemo(() => [...makes].sort((a, b) => a[0].localeCompare(b[0], "nb")), [makes]);
  const mdList = f.mk.flatMap(mk => [...(makes.get(mk)?.md || [])].map(([md, c]) => [`${mk}|${md}`, f.mk.length > 1 ? `${mk} ${md}` : md, c])).sort((a, b) => a[1].localeCompare(b[1], "nb", { numeric: true }));
  const unknownWd = useMemo(() => (f.awd ? shown.filter(c => !c.wd && matches(c, { ...f, awd: false }, today())).length : 0), [shown, f]);
  const unknownR = useMemo(() => (f.minR ? shown.filter(c => c.fu === "E" && !rangeOf(c) && matches(c, { ...f, minR: 0 }, today())).length : 0), [shown, f]);
  const active = key !== "[]";
  const sort = f.sort === "naermest" && !f.from ? "nyest" : f.sort;
  return (
    <div className="side">
      <form className="sok" onSubmit={e => e.preventDefault()}>
        <div className="sok-topp"><h1>{map ? "Kart" : "Biler"}</h1>{active && <div className="sok-valg">
          {search ? <button type="button" className="lenke" onClick={() => dropSearch(key)}>Fjern lagret søk</button> : all.length + away.length > MAX_HITS ? <span className="dempet">Under {num(MAX_HITS)} biler kan lagres som søk</span> : <button type="button" className="lenke" onClick={() => saveSearch(f)}>Lagre søket</button>}
          <button type="button" className="lenke" onClick={() => setFilters({ ...NO_FILTER, sort: f.sort })}>Nullstill</button></div>}</div>
        <Choice label="Fylke" multi all="Alle" options={FYLKER.map(x => [x, x])} value={f.fy} onChange={fy => set({ fy })} />
        <div className="rad felter brede">
          <label>Merke<select value="" onChange={e => e.target.value && set({ mk: [...new Set([...f.mk, e.target.value])] })}><option value="">Legg til merke</option>{mkList.map(([k, v]) => <option key={k} value={k}>{k} ({v.n})</option>)}</select></label>
          <label>Modell<select value="" disabled={!f.mk.length} onChange={e => e.target.value && set({ md: [...new Set([...f.md, e.target.value])] })}><option value="">{f.mk.length ? "Legg til modell" : "Velg merke først"}</option>{mdList.map(([k, t, c]) => <option key={k} value={k}>{t} ({c})</option>)}</select></label>
          <Num label="Pris fra" value={f.minP} onChange={minP => set({ minP })} /><Num label="Pris til" value={f.maxP} hint="ingen grense" onChange={maxP => set({ maxP })} />
          <Num label="Maks km" value={f.maxKm} hint="ingen grense" onChange={maxKm => set({ maxKm })} />
          <button type="button" className="knapp lys" aria-expanded={more} aria-controls="flere-filtre" onClick={() => setMore(m => !m)}>{more ? "Færre filtre" : `Flere filtre${extra.length ? ` (${extra.length})` : ""}`}</button>
        </div>
        {more && <div id="flere-filtre">
          <Choice label="Drivstoff" multi all="Alle" options={Object.entries(FUELS).map(([k, [t]]) => [k, t])} value={f.fu} onChange={fu => set({ fu })} />
          <Choice label="Karosseri" multi all="Alle" options={Object.entries(BODY)} value={f.bo} onChange={bo => set({ bo })} />
          <Choice label="Girkasse" all="Alle" options={Object.entries(GEAR)} value={f.g} onChange={g => set({ g })} />
          <Choice label="Prisnivå" all="Alle" options={Object.entries(LEVEL)} value={f.level} onChange={level => set({ level })} />
          <Choice label="Selger" all="Alle" options={[["P", "Privat"], ["F", "Forhandler"]]} value={f.sg} onChange={sg => set({ sg })} />
          <div className="rad felter brede">
            <Num label="Årsmodell fra" plain value={f.minY} onChange={minY => set({ minY })} /><Num label="Årsmodell til" plain value={f.maxY} onChange={maxY => set({ maxY })} /><Num label="Rekkevidde fra, km" value={f.minR} hint="elbil" onChange={minR => set({ minR })} />
            <label>Avstand fra<select value={f.from} onChange={e => set({ from: e.target.value, ...(e.target.value ? {} : { maxDist: 0 }) })}><option value="">Ikke valgt</option>{Object.entries(PLACES).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></label>
            <label>Innenfor<select value={f.maxDist} disabled={!f.from} onChange={e => set({ maxDist: +e.target.value })}><option value="0">Hele området</option>{[25, 50, 100, 200, 300].map(d => <option key={d} value={d}>{d} km i luftlinje</option>)}</select></label>
            <label>Søk<input type="search" value={f.q} placeholder="Octavia, Ålgård …" onChange={e => set({ q: e.target.value })} /></label>
          </div>
          <div className="brytere"><Toggle on={f.awd} set={awd => set({ awd })}>Firehjulsdrift</Toggle><Toggle on={f.onlyNew} set={onlyNew => set({ onlyNew })}>Lagt ut siste sju dager</Toggle><Toggle on={f.onlyCut} set={onlyCut => set({ onlyCut })}>Satt ned i pris</Toggle></div>
        </div>}
        {(f.mk.length > 0 || f.md.length > 0 || (!more && extra.length > 0)) && <div className="valg brikker">{f.mk.map(s => <button type="button" key={s} aria-pressed="true" aria-label={`Fjern ${s}`} onClick={() => set({ mk: f.mk.filter(x => x !== s), md: f.md.filter(x => !x.startsWith(`${s}|`)) })}>{s} ×</button>)}{f.md.map(s => <button type="button" key={s} aria-pressed="true" aria-label={`Fjern ${s.replace("|", " ")}`} onClick={() => set({ md: f.md.filter(x => x !== s) })}>{s.replace("|", " ")} ×</button>)}{!more && extra.map(x => <button type="button" key={x.text} aria-pressed="true" aria-label={`Fjern ${x.text}`} onClick={() => set(x.clear)}>{x.text} ×</button>)}</div>}
      </form>

      <section className="resultater" aria-live="polite">
        <header className="res-topp">
          <h2><b>{num(list.length)}</b> {list.length === 1 ? "bil" : "biler"}</h2>
          <div className="res-valg">
            {!map && <label className="sorter">Sorter<select value={sort} onChange={e => set({ sort: e.target.value })}>{SORT.map(([v, t]) => <option key={v} value={v}>{t}</option>)}{f.from && <option value="naermest">Nærmest {PLACES[f.from][0]}</option>}</select></label>}
            <div className="visning" role="group" aria-label="Vis som">
              {[["bilder", "Bilder"], ["tabell", "Tabell"]].map(([v, t]) => <button key={v} type="button" aria-pressed={!map && view === v} onClick={() => { setView(v); if (map) go("biler"); }}>{t}</button>)}
              <button type="button" aria-pressed={!!map} onClick={() => go("kart")}>Kart</button>
            </div>
          </div>
        </header>
        {(fresh.length > 0 || away.length > 0) && <div className="valg utvalg">
          <button type="button" aria-pressed={list === all} onClick={() => { setOnlyNews(false); setShowHidden(false); }}>Alle {num(all.length)}</button>
          {fresh.length > 0 && <button type="button" aria-pressed={list === fresh} onClick={() => { setOnlyNews(true); setShowHidden(false); }}>{[n2.ny && plural(n2.ny, "ny", "nye"), n2.kutt && `${num(n2.kutt)} satt ned`].filter(Boolean).join(", ")} siden {date(news.since)}</button>}
          {away.length > 0 && <button type="button" aria-pressed={list === away} onClick={() => setShowHidden(true)}>{num(away.length)} skjult</button>}</div>}
        {unknownR > 0 && <p className="fotnote">{plural(unknownR, "elbil", "elbiler")} til passer, men annonsen oppgir ikke rekkevidde.</p>}
        {unknownWd > 0 && <p className="fotnote">{plural(unknownWd, "bil", "biler")} til passer, men annonsen oppgir ikke hjuldrift.</p>}
        {!list.length && <p className="tom">Ingen biler passer. <button type="button" className="lenke" onClick={() => setFilters(NO_FILTER)}>Nullstill</button></p>}
        {map ? <MapView items={list} />
          : view === "bilder" ? <ol className="kortliste">{list.slice(0, n).map((c, i) => <CarCard key={c.id} c={c} no={i + 1} tag={tags[c.id] && (tags[c.id] === "ny" ? "Ny" : "Satt ned")} />)}</ol>
          : <div className="rulle"><table className="tabell"><thead><tr><th>Bil</th><th className="h">År</th><th className="h">Km</th><th>Drivstoff</th><th>Gir</th><th className="h">Pris</th><th>Prisnivå</th><th>Sted</th>{f.from && <th className="h">Avstand</th>}<th className="h">Lagt ut</th><th /></tr></thead>
              <tbody>{list.slice(0, n * 3).map(c => <tr key={c.id}><td><button type="button" className="lenke" onClick={() => open(c.id)}>{c.name}</button></td><td className="h">{c.y}</td><td className="h">{c.km == null ? "–" : num(c.km)}</td><td>{FUEL[c.fu]}</td><td>{GEAR[c.g] || "–"}</td><td className="h">{kr(c.p)}</td><td><Level c={c} /></td><td>{c.loc || c.fy}</td>{f.from && <td className="h">{distance(c, f) == null ? "–" : km(distance(c, f))}</td>}<td className="h">{date(c.pub)}</td><td className="handling"><SaveButton id={c.id} /><HideButton c={c} /></td></tr>)}</tbody></table></div>}
        {!map && list.length > (view === "tabell" ? n * 3 : n) && <button type="button" className="knapp midt" onClick={() => setN(x => x + 24)}>Vis flere av {plural(list.length, "bil", "biler")}</button>}
      </section>
    </div>
  );
}
