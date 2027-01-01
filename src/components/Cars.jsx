import { useEffect, useMemo, useState } from "react";
import { useApp } from "../lib/data.js";
import { BODY, FUEL, FUELS, FYLKER, GEAR, LEVEL, PLACES, applyFilters, distance, matches } from "../lib/logic.js";
import { NO_FILTER, filterCode } from "../lib/store.js";
import { date, km, kr, num, plural, today } from "../lib/format.js";
import { CarCard, Choice, Level, SaveButton, Toggle } from "./ui.jsx";
import MapView from "./MapView.jsx";

const SORT = [["nyest", "Nyest"], ["billigst", "Mest under lignende"], ["pris", "Lavest pris"], ["km", "Færrest km"], ["aar", "Nyeste årsmodell"], ["kutt", "Størst prisnedsettelse"], ["lengst", "Lengst ute"]];
const SECRETS = "https://github.com/CKoomen01/bilscreener/settings/secrets/actions";

/** Tallfelt som lagrer når du går ut av det, så listen ikke hopper for hvert siffer. */
function Num({ label, value, onChange, hint = "ingen", plain = false }) {
  const [t, setT] = useState(null);
  const done = () => { if (t != null) onChange(+t.replace(/\D/g, "")); setT(null); };
  return <label>{label}<input inputMode="numeric" value={t ?? (value ? (plain ? value : num(value)) : "")} placeholder={hint} onChange={e => setT(e.target.value)} onBlur={done} onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()} /></label>;
}

function ByMail({ f }) {
  const [copied, setCopied] = useState(false);
  const code = JSON.stringify(filterCode(f)), empty = code === "{}";
  useEffect(() => setCopied(false), [code]);
  return (
    <details className="flere epost"><summary>Få dette søket på e-post</summary>
      <p>Du får én e-post om dagen med nye treff og priskutt, høyst 15 biler. Kopier koden for valgene over, og lim den inn som secret med navnet SOK på GitHub. Der ligger også e-postadressen din, og den vises aldri på siden.</p>
      <div className="knapper"><button type="button" className="knapp" disabled={empty} onClick={() => navigator.clipboard.writeText(code).then(() => setCopied(true))}>{copied ? "Koden er kopiert" : "Kopier koden"}</button><a className="lenke" href={SECRETS} target="_blank" rel="noreferrer">Åpne secrets på GitHub ↗</a>{empty && <span className="dempet">Velg noe først, ellers gjelder søket alle bilene.</span>}</div>
    </details>);
}

export default function Cars({ map }) {
  const { cars, filters: f, setFilters, open, go } = useApp();
  const [n, setN] = useState(24);
  const [view, setView] = useState("bilder");
  const set = patch => setFilters(s => ({ ...s, ...patch }));
  const list = useMemo(() => applyFilters(cars, f, today()), [cars, f]);
  useEffect(() => setN(24), [f]);
  const makes = useMemo(() => {
    const m = new Map();
    for (const c of cars) { if (!m.has(c.mk)) m.set(c.mk, { n: 0, md: new Map() }); const e = m.get(c.mk); e.n++; if (c.md) e.md.set(c.md, (e.md.get(c.md) || 0) + 1); }
    return m;
  }, [cars]);
  const mkList = useMemo(() => [...makes].sort((a, b) => a[0].localeCompare(b[0], "nb")), [makes]);
  const mdList = f.mk.flatMap(mk => [...(makes.get(mk)?.md || [])].map(([md, c]) => [`${mk}|${md}`, f.mk.length > 1 ? `${mk} ${md}` : md, c])).sort((a, b) => a[1].localeCompare(b[1], "nb", { numeric: true }));
  const unknownWd = useMemo(() => (f.awd ? cars.filter(c => !c.wd && matches(c, { ...f, awd: false }, today())).length : 0), [cars, f]);
  const active = Object.keys(filterCode(f)).length > 0 || f.onlyNew || f.onlyCut;
  const sort = f.sort === "naermest" && !f.from ? "nyest" : f.sort;
  return (
    <div className="side">
      <form className="sok" onSubmit={e => e.preventDefault()}>
        <div className="sok-topp"><h1>{map ? "På kartet" : "Hva ser du etter?"}</h1>{active && <button type="button" className="lenke" onClick={() => setFilters({ ...NO_FILTER, sort: f.sort })}>Nullstill valgene</button>}</div>
        <Choice label="Fylke" multi all="Alle" options={FYLKER.map(x => [x, x])} value={f.fy} onChange={fy => set({ fy })} />
        <Choice label="Drivstoff" multi all="Alle" options={Object.entries(FUELS).map(([k, [t]]) => [k, t])} value={f.fu} onChange={fu => set({ fu })} />
        <Choice label="Karosseri" multi all="Alle" options={Object.entries(BODY)} value={f.bo} onChange={bo => set({ bo })} />
        <Choice label="Girkasse" all="Alle" options={Object.entries(GEAR)} value={f.g} onChange={g => set({ g })} />
        <Choice label="Prisnivå" all="Alle" options={Object.entries(LEVEL)} value={f.level} onChange={level => set({ level })} />
        <Choice label="Selger" all="Alle" options={[["P", "Privat"], ["F", "Forhandler"]]} value={f.sg} onChange={sg => set({ sg })} />
        <div className="rad felter brede">
          <label>Merke<select value="" onChange={e => e.target.value && set({ mk: [...new Set([...f.mk, e.target.value])] })}><option value="">Legg til merke</option>{mkList.map(([k, v]) => <option key={k} value={k}>{k} ({v.n})</option>)}</select></label>
          <label>Modell<select value="" disabled={!f.mk.length} onChange={e => e.target.value && set({ md: [...new Set([...f.md, e.target.value])] })}><option value="">{f.mk.length ? "Legg til modell" : "Velg merke først"}</option>{mdList.map(([k, t, c]) => <option key={k} value={k}>{t} ({c})</option>)}</select></label>
          <Num label="Pris fra" value={f.minP} onChange={minP => set({ minP })} /><Num label="Pris til" value={f.maxP} hint="ingen grense" onChange={maxP => set({ maxP })} />
          <Num label="Årsmodell fra" plain value={f.minY} onChange={minY => set({ minY })} /><Num label="Årsmodell til" plain value={f.maxY} onChange={maxY => set({ maxY })} /><Num label="Maks km" value={f.maxKm} hint="ingen grense" onChange={maxKm => set({ maxKm })} />
          <label>Avstand fra<select value={f.from} onChange={e => set({ from: e.target.value, ...(e.target.value ? {} : { maxDist: 0 }) })}><option value="">Ikke valgt</option>{Object.entries(PLACES).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label>Innenfor<select value={f.maxDist} disabled={!f.from} onChange={e => set({ maxDist: +e.target.value })}><option value="0">Hele området</option>{[25, 50, 100, 200, 300].map(d => <option key={d} value={d}>{d} km i luftlinje</option>)}</select></label>
          <label>Søk<input type="search" value={f.q} placeholder="Octavia, Ålgård …" onChange={e => set({ q: e.target.value })} /></label>
        </div>
        {(f.mk.length > 0 || f.md.length > 0) && <div className="valg brikker">{f.mk.map(s => <button type="button" key={s} aria-pressed="true" aria-label={`Fjern ${s}`} onClick={() => set({ mk: f.mk.filter(x => x !== s), md: f.md.filter(x => !x.startsWith(`${s}|`)) })}>{s} ×</button>)}{f.md.map(s => <button type="button" key={s} aria-pressed="true" aria-label={`Fjern ${s.replace("|", " ")}`} onClick={() => set({ md: f.md.filter(x => x !== s) })}>{s.replace("|", " ")} ×</button>)}</div>}
        <div className="brytere"><Toggle on={f.awd} set={awd => set({ awd })}>Firehjulsdrift</Toggle><Toggle on={f.onlyNew} set={onlyNew => set({ onlyNew })}>Lagt ut siste sju dager</Toggle><Toggle on={f.onlyCut} set={onlyCut => set({ onlyCut })}>Satt ned i pris</Toggle></div>
        <ByMail f={f} />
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
        {unknownWd > 0 && <p className="fotnote">{plural(unknownWd, "bil", "biler")} til passer med resten av valgene, men annonsen oppgir ikke hjuldrift.</p>}
        {!list.length && <p className="tom">Ingen biler passer med alle valgene. <button type="button" className="lenke" onClick={() => setFilters(NO_FILTER)}>Nullstill valgene</button></p>}
        {map ? <MapView items={list} />
          : view === "bilder" ? <ol className="kortliste">{list.slice(0, n).map((c, i) => <CarCard key={c.id} c={c} no={i + 1} />)}</ol>
          : <div className="rulle"><table className="tabell"><thead><tr><th>Bil</th><th className="h">År</th><th className="h">Km</th><th>Drivstoff</th><th>Gir</th><th className="h">Pris</th><th>Prisnivå</th><th>Sted</th>{f.from && <th className="h">Avstand</th>}<th className="h">Lagt ut</th><th /></tr></thead>
              <tbody>{list.slice(0, n * 3).map(c => <tr key={c.id}><td><button type="button" className="lenke" onClick={() => open(c.id)}>{c.name}</button></td><td className="h">{c.y}</td><td className="h">{c.km == null ? "–" : num(c.km)}</td><td>{FUEL[c.fu]}</td><td>{GEAR[c.g] || "–"}</td><td className="h">{kr(c.p)}</td><td><Level c={c} /></td><td>{c.loc || c.fy}</td>{f.from && <td className="h">{distance(c, f) == null ? "–" : km(distance(c, f))}</td>}<td className="h">{date(c.pub)}</td><td><SaveButton id={c.id} /></td></tr>)}</tbody></table></div>}
        {!map && list.length > (view === "tabell" ? n * 3 : n) && <button type="button" className="knapp midt" onClick={() => setN(x => x + 24)}>Vis flere av {plural(list.length, "bil", "biler")}</button>}
      </section>
    </div>
  );
}
