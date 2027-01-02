import { useState } from "react";
import { useApp } from "../lib/data.js";
import { date, dateY, kr, num, pct, pctAbs, plural } from "../lib/format.js";
import { CarImg, CarRow, Photo, facts, photoFor } from "./ui.jsx";

const named = c => ({ ...c, name: `${c.mk} ${c.md || ""}`.trim() });

export default function Weekly() {
  const { weeks, open, byId, hidden } = useApp();
  const [i, setI] = useState(0);
  if (!weeks) return <div className="side"><p className="tom" role="status">Henter ukens utgave …</p></div>;
  const u = weeks[i];
  if (!u) return <div className="side"><h1 className="tittel">Ukens utgave</h1><p className="ingress">Den første utgaven kommer søndag.</p></div>;
  const vis = l => l.map(named).filter(c => !hidden.includes(c.id)), finds = vis(u.finds), cuts = vis(u.topCuts), find = finds[0], no = weeks.length - i;
  const figures = [
    u.fresh > 0 && [u.fresh, u.partial ? "nye biler (minst)" : "nye biler"],
    u.fresh > 0 && [u.cheap, "av dem billige"],
    u.cuts > 0 && [u.cuts, "satt ned i pris"],
    !u.partial && u.gone > 0 && [u.gone, u.days != null ? `borte, median ${plural(u.days, "dag", "dager")} ute` : "borte"],
  ].filter(Boolean);
  return (
    <>
      <section className="forside utgave">
        <Photo id={photoFor(find?.fy, no)} className="forside-bilde" eager />
        <div className="forside-tekst"><p className="stikk">Utgave {no}, {dateY(u.day)}</p><h1>Ukens utgave</h1><p className="ingress">{date(u.from)} til {date(u.to)}</p></div>
      </section>
      <div className="side">
        <nav className="bla" aria-label="Utgaver"><button type="button" className="lenke" disabled={i >= weeks.length - 1} onClick={() => setI(i + 1)}>← Forrige uke</button><button type="button" className="lenke" disabled={!i} onClick={() => setI(i - 1)}>Neste uke →</button></nav>
        {figures.length ? <section className="puls tall">{figures.map(([v, t]) => <div key={t}><b>{num(v)}</b><span>{t}</span></div>)}</section> : <p className="tom">Ingen data fra denne uken.</p>}
        {find && (
          <article className="ukesfunn"><button type="button" disabled={!byId.has(find.id)} onClick={() => open(find.id)} aria-label={find.name}><CarImg c={find} /></button>
            <div><h2>Ukens funn</h2><h3><button type="button" disabled={!byId.has(find.id)} onClick={() => open(find.id)}>{find.name}</button></h3><p>{facts(find)} · {find.loc || find.fy}</p><p>{kr(find.p)}, {pctAbs(find.level.diff)} under {plural(find.level.n, "lignende bil", "lignende biler")}</p></div></article>)}
        <div className="seksjon to-spalter">
          <div><header className="seksjon-topp"><h2>Flere funn</h2></header>{finds.length > 1 ? <ol className="rekker">{finds.slice(1).map((c, n) => <CarRow key={c.id} c={c} no={n + 1} />)}</ol> : <p className="tom">Ingen flere denne uken.</p>}</div>
          <div><header className="seksjon-topp"><h2>Største prisavslag</h2></header>{cuts.length ? <ol className="rekker">{cuts.map((c, n) => <CarRow key={c.id} c={c} no={n + 1} right={<><b>{pct(c.drop, 1)}</b><small>{kr(c.p)}</small></>} />)}</ol> : <p className="tom">Ingen denne uken.</p>}</div>
        </div>
        <section className="seksjon"><header className="seksjon-topp"><h2>Forsvant raskest</h2></header>
          {u.fast.length ? <div className="rulle"><table className="tabell"><thead><tr><th>Modell</th><th className="h">Dager ute, median</th><th className="h">Annonser borte</th></tr></thead><tbody>{u.fast.map(m => <tr key={m.mk + m.md}><td>{m.mk} {m.md}</td><td className="h">{num(m.days)}</td><td className="h">{num(m.n)}</td></tr>)}</tbody></table></div>
            : <p className="tom">{u.partial ? "Kommer når siden har fulgt annonsene i en hel uke." : "For få annonser."}</p>}</section>
        <p className="fotnote">Priser fra dagen utgaven kom. {u.partial ? "Annonser som kom og forsvant i løpet av uken, er ikke med." : u.covered < 7 ? `Data fra ${u.covered} av 7 dager.` : ""} Borte betyr ikke nødvendigvis solgt.</p>
      </div>
    </>
  );
}
