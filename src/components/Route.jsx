import { useApp } from "../lib/data.js";
import { PLACES, distKm } from "../lib/logic.js";
import { MAX_STOPS, length, mapsUrl, plan, start } from "../lib/rute.js";
import { routeStore, useStore } from "../lib/store.js";
import { kr, num } from "../lib/format.js";
import { ListTabs } from "./Saved.jsx";
import { Toggle, facts, place } from "./ui.jsx";

export default function Route() {
  const { saved, byId, open, go } = useApp();
  const [R, setR] = useStore(routeStore);
  const cars = [...new Set(saved.map(id => byId.get(id)))].filter(c => c && !c.status), ok = cars.filter(c => c.lat != null && c.lon != null);
  const from = start(R.from) || start("stavanger");
  const on = ok.filter(c => !R.off.includes(c.id)).slice(0, MAX_STOPS), ids = on.map(c => c.id);
  // Egen rekkefølge gjelder bare så lenge det er de samme bilene
  const own = R.order.length === ids.length && R.order.every(x => ids.includes(x));
  const stops = own ? R.order.map(x => on.find(c => c.id === x)) : plan(from, on, R.back);
  const set = p => setR(s => ({ ...s, order: [], ...p }));
  const up = i => { const o = stops.map(c => c.id); [o[i - 1], o[i]] = [o[i], o[i - 1]]; set({ order: o }); };
  const toggle = id => set({ off: R.off.includes(id) ? R.off.filter(x => x !== id) : [...R.off, id] });
  return (
    <div className="side">
      <ListTabs at="rute" />
      <h1 className="tittel">Visningsrute</h1>
      {!ok.length ? <p className="ingress">Lagre biler du vil se på, så foreslår siden en rekkefølge. <button type="button" className="lenke" onClick={() => go("biler")}>Se bilene</button></p> : <>
        <p className="ingress">Velg biler og startsted. Google Maps regner ut vei, ferje og kjøretid.</p>
        <div className="rad felter"><label>Start fra<select value={R.from} onChange={e => set({ from: e.target.value })}>{Object.entries(PLACES).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select></label><Toggle on={R.back} set={v => set({ back: v })}>Tilbake til start</Toggle></div>
        <fieldset className="sjekk ruteliste"><legend>Biler å besøke</legend>{ok.map(c => <div key={c.id}><label><input type="checkbox" checked={ids.includes(c.id)} disabled={!ids.includes(c.id) && ids.length >= MAX_STOPS} onChange={() => toggle(c.id)} /><span><b>{c.name}</b> {facts(c)}, {place(c)}</span></label></div>)}</fieldset>
        {ids.length >= MAX_STOPS && ok.length > MAX_STOPS && <p className="fotnote">Google Maps tar høyst {MAX_STOPS} biler per rute. Fjern én for å velge en annen.</p>}
        {stops.length > 0 && <section className="seksjon"><header className="seksjon-topp"><h2>Foreslått rekkefølge</h2><span className="dempet">rundt {num(length(from, stops, R.back))} km i luftlinje</span></header>
          <ol className="stopp"><li><span>Start</span><div><b>{from.name}</b></div></li>
            {stops.map((c, i) => { const p = stops[i - 1] || from; return <li key={c.id}><span>{i + 1}</span><div><button type="button" className="lenke" onClick={() => open(c.id)}>{c.name}</button><small>{place(c)}, {kr(c.p)}. {num(distKm(p.lat, p.lon, c.lat, c.lon))} km fra forrige.</small></div>{i > 0 && <button type="button" className="knapp lys" aria-label={`Flytt ${c.name} opp`} onClick={() => up(i)}>Flytt opp</button>}</li>; })}
            {R.back && <li><span>Slutt</span><div><b>{from.name}</b></div></li>}</ol>
          <div className="knapper"><a className="knapp" href={mapsUrl(from, stops, R.back)} target="_blank" rel="noreferrer">Åpne i Google Maps ↗</a>{own && <button type="button" className="lenke" onClick={() => set({})}>Tilbake til forslaget</button>}</div>
          <p className="fotnote">Rekkefølgen er regnet i luftlinje. Fjorder og fjell kan gjøre en annen rekkefølge raskere. Private biler er plassert omtrentlig, så avtal adresse med selgeren.</p></section>}
      </>}
      {cars.length > ok.length && <p className="fotnote">{cars.length - ok.length} lagret uten kartposisjon er ikke med.</p>}
    </div>);
}
