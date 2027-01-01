import { useMemo, useState } from "react";
import { useApp } from "../lib/data.js";
import { FUEL, FUELS, FYLKER, median } from "../lib/logic.js";
import { dateY, kr, num, pctAbs } from "../lib/format.js";
import { Choice } from "./ui.jsx";

export default function Gone() {
  const { gone, open, meta } = useApp();
  const [f, setF] = useState({ fy: [], fu: [], q: "", sort: "dato" });
  const [n, setN] = useState(50);
  const set = p => { setF(s => ({ ...s, ...p })); setN(50); };
  const list = useMemo(() => {
    const w = f.q.trim().toLowerCase().split(/\s+/), fu = f.fu.flatMap(k => FUELS[k][1]);
    const by = { dato: c => -Date.parse(c.gone), raskest: c => c.days ?? 1e9, pris: c => c.p }[f.sort];
    return (gone || []).filter(c => (!f.fy.length || f.fy.includes(c.fy)) && (!fu.length || fu.includes(c.fu)) && w.every(x => c.name.toLowerCase().includes(x))).sort((a, b) => by(a) - by(b));
  }, [gone, f]);
  const days = median(list.map(c => c.days)), cut = list.filter(c => c.prices.at(-1)[1] < c.prices[0][1]).length;
  return (
    <div className="side">
      <h1 className="tittel">Borte</h1>
      <p className="ingress">Annonser som er forsvunnet fra Finn siste 60 dager. Bilen kan være solgt, tatt ned eller lagt ut på nytt. Finn oppgir ikke hvilken, og heller ikke hva bilen gikk for.</p>
      {gone && !gone.length ? <p className="beskjed">Ingen annonser er registrert som borte ennå. {meta?.start ? "En annonse må mangle to innhentinger på rad før den havner her." : "Oversikten starter med den første innhentingen på den nye siden."}</p> : <>
        <div className="sok">
          <Choice label="Fylke" multi all="Alle" options={FYLKER.map(x => [x, x])} value={f.fy} onChange={fy => set({ fy })} />
          <Choice label="Drivstoff" multi all="Alle" options={Object.entries(FUELS).map(([k, [t]]) => [k, t])} value={f.fu} onChange={fu => set({ fu })} />
          <div className="rad felter"><label>Merke eller modell<input type="search" value={f.q} onChange={e => set({ q: e.target.value })} /></label><label>Sorter<select value={f.sort} onChange={e => set({ sort: e.target.value })}><option value="dato">Sist borte</option><option value="raskest">Kortest ute</option><option value="pris">Lavest pris</option></select></label></div>
        </div>
        <section className="puls tall tre"><div><b>{num(list.length)}</b><span>annonser borte siste 60 dager</span></div><div><b>{days == null ? "–" : num(days)}</b><span>dager ute, median</span></div><div><b>{list.length ? pctAbs(cut / list.length) : "–"}</b><span>var satt ned i pris før de forsvant</span></div></section>
        <div className="rulle"><table className="tabell"><thead><tr><th>Bil</th><th className="h">År</th><th className="h">Km</th><th>Drivstoff</th><th>Sted</th><th className="h">Borte</th><th className="h">Dager ute</th><th className="h">Første pris</th><th className="h">Siste pris</th></tr></thead>
          <tbody>{list.slice(0, n).map(c => <tr key={c.id}><td><button type="button" className="lenke" onClick={() => open(c.id)}>{c.name}</button></td><td className="h">{c.y}</td><td className="h">{num(c.km)}</td><td>{FUEL[c.fu]}</td><td>{c.loc || c.fy}</td><td className="h">{dateY(c.gone)}</td><td className="h">{num(c.days)}</td><td className="h">{kr(c.prices[0][1])}</td><td className="h">{kr(c.p)}</td></tr>)}</tbody></table></div>
        {!list.length && <p className="tom">{gone ? "Ingen annonser passer med valgene." : "Henter annonser …"}</p>}
        {list.length > n && <button type="button" className="knapp midt" onClick={() => setN(x => x + 100)}>Vis flere</button>}</>}
    </div>
  );
}
