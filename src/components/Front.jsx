import { useMemo } from "react";
import { useApp } from "../lib/data.js";
import { FYLKER, applyFilters, lastCut } from "../lib/logic.js";
import { NO_FILTER } from "../lib/store.js";
import { date, daysBetween, kr, num, pct, pctAbs, plural, today } from "../lib/format.js";
import { latestIssue } from "../lib/more.js";
import { CarRow, Photo, bilder, facts, photoFor, slug } from "./ui.jsx";

export default function Front() {
  const { cars, meta, open, go, setFilters } = useApp();
  const now = today();
  const s = useMemo(() => {
    const byLevel = applyFilters(cars, { ...NO_FILTER, level: "billig", sort: "billigst" }, now);
    // Avvik på over 35 % skyldes oftest feil i annonsen eller noe galt med bilen, så de får ikke forsiden
    const cheap = byLevel.filter(c => daysBetween(c.pub, now) <= 3 && c.level.diff > -0.35 && c.level.n >= 10 && c.chk && c.img), seen = new Set();
    // Én bil per modell, så listen ikke fylles av samme bil
    const top = cheap.filter(c => !seen.has(c.name) && seen.add(c.name)).slice(0, 7);
    const cut = cars.filter(c => !c.ex && lastCut(c)), sc = new Set();
    const cuts = cut.filter(c => { const k = lastCut(c); return daysBetween(k.date, now) <= 7 && k.drop > -0.4; }).sort((a, b) => lastCut(a).drop - lastCut(b).drop).filter(c => !sc.has(c.name) && sc.add(c.name)).slice(0, 6);
    const per = Object.fromEntries(FYLKER.map(f => [f, { n: 0, cheap: 0 }]));
    for (const c of cars) { per[c.fy].n++; if (c.level?.lvl === "billig") per[c.fy].cheap++; }
    return { nCheap: byLevel.length, top, nCut: cut.length, cuts, fresh: cars.filter(c => c.pub && daysBetween(c.pub, now) <= 7).length, per };
  }, [cars, now]);
  const lead = s.top[0];
  const show = f => { setFilters({ ...NO_FILTER, ...f }); go("biler"); };
  return (
    <>
      <section className="forside">
        <Photo id={photoFor(lead?.fy, new Date().getDate())} className="forside-bilde" eager />
        {lead && (
          <div className="forside-tekst">
            <p className="stikk">Nytt funn, langt under lignende biler</p>
            <h1><button type="button" onClick={() => open(lead.id)}>{lead.name}</button></h1>
            <p className="ingress">Denne i {lead.loc || lead.fy} er priset {pctAbs(lead.level.diff)} under {plural(lead.level.n, "lignende bil", "lignende biler")}. Finn ut hvorfor før du tror på prisen.</p>
            <p className="forside-pris">{kr(lead.p)} <small>{facts(lead)}</small></p>
            <button type="button" className="knapp gul" onClick={() => open(lead.id)}>Se bilen →</button>
          </div>)}
      </section>

      <div className="side">
        <section className="puls" aria-label="Markedet nå">
          <button type="button" onClick={() => show({})}><b>{num(cars.length)}</b><span>bruktbiler til salgs i ti fylker</span></button>
          <button type="button" onClick={() => show({ onlyNew: true })}><b>{num(s.fresh)}</b><span>av dem lagt ut siste sju dager</span></button>
          <button type="button" onClick={() => show({ level: "billig", sort: "billigst" })}><b>{num(s.nCheap)}</b><span>minst 8 % under lignende biler</span></button>
          <button type="button" onClick={() => show({ onlyCut: true, sort: "kutt" })}><b>{num(s.nCut)}</b><span>er satt ned i pris</span></button>
        </section>

        <section className="seksjon to-spalter">
          <div>
            <header className="seksjon-topp"><h2>Nye funn</h2><button type="button" className="lenke" onClick={() => show({ level: "billig", sort: "billigst" })}>Se alle</button></header>
            <p className="dempet under">Lagt ut siste tre dager, lest og 8–35 % under lignende</p>
            {s.top.length > 1 ? <ol className="rekker">{s.top.slice(1).map((c, i) => <CarRow key={c.id} c={c} no={i + 1} />)}</ol> : <p className="tom">Ingen biler fra de siste tre dagene er klart billigere enn de lignende.</p>}
          </div>
          <div>
            <header className="seksjon-topp"><h2>Satt ned denne uken</h2><button type="button" className="lenke" onClick={() => show({ onlyCut: true, sort: "kutt" })}>Se alle</button></header>
            <p className="dempet under">Størst avslag i prosent, én bil per modell</p>
            {s.cuts.length ? <ol className="rekker">{s.cuts.map((c, i) => { const k = lastCut(c); return <CarRow key={c.id} c={c} no={i + 1} right={<><b>{pct(k.drop, 1)}</b><small>{kr(k.to)}</small></>} />; })}</ol> : <p className="tom">Ingen prisnedsettelser siste sju dager.</p>}
          </div>
        </section>

        <button type="button" className="ukeslenke" onClick={() => go("ukens")}><strong>Ukens utgave</strong><span>Funn og prisavslag i uken frem til {date(latestIssue(now))} →</span></button>

        <section className="seksjon">
          <header className="seksjon-topp"><h2>Ti fylker</h2><button type="button" className="lenke" onClick={() => go("kart")}>Se på kartet</button></header>
          <div className="steder fylker">
            {FYLKER.map(f => (
              <button type="button" key={f} className="sted" onClick={() => show({ fy: [f] })}>
                {bilder[slug(f)] && <Photo id={slug(f)} credit={false} />}
                <span><strong>{f}</strong><small>{num(s.per[f].n)} biler · {num(s.per[f].cheap)} billige</small></span>
              </button>))}
          </div>
        </section>
        {meta?.stale && <p className="varsel">Siste innhenting var ikke fullstendig ({meta.failed.join(", ")}). Tallene der er fra før.</p>}
      </div>
    </>
  );
}
