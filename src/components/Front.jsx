import { useMemo } from "react";
import { useApp } from "../lib/data.js";
import { FYLKER, applyFilters, lastCut } from "../lib/logic.js";
import { NO_FILTER } from "../lib/store.js";
import { date, daysBetween, kr, num, pct, pctAbs, plural, today } from "../lib/format.js";
import { latestIssue } from "../lib/more.js";
import { changes, count, describe } from "../lib/folg.js";
import { matches } from "../lib/logic.js";
import { CarRow, Photo, bilder, facts, place, photoFor, slug } from "./ui.jsx";

/** Lagrede søk med det som er kommet siden du sist åpnet dem. */
function Searches() {
  const { shown, searches, openSearch, dropSearch } = useApp();
  const rows = useMemo(() => searches.map(s => { const l = shown.filter(c => matches(c, { ...NO_FILTER, ...s.f }, today())); return { s, n: l.length, ...count(changes(l, s.seen)) }; }), [shown, searches]);
  if (!rows.length) return null;
  return (
    <section className="seksjon"><header className="seksjon-topp"><h2>Lagrede søk</h2></header>
      <ul className="lagrede-sok">{rows.map(({ s, n, ny, kutt }) => (
        <li key={s.key}><button type="button" onClick={() => openSearch(s)}><b>{describe(s.f)}</b><small>{plural(n, "bil", "biler")}</small><span className={ny || kutt ? "nytt" : ""}>{[ny && plural(ny, "ny", "nye"), kutt && `${num(kutt)} satt ned`].filter(Boolean).join(", ") || "Ingen nye"}</span></button>
          <button type="button" className="lenke" aria-label={`Fjern søket ${describe(s.f)}`} onClick={() => dropSearch(s.key)}>Fjern</button></li>))}</ul>
    </section>);
}

export default function Front() {
  const { shown: cars, meta, open, go, setFilters } = useApp();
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
            <p className="stikk">{pctAbs(lead.level.diff)} under {plural(lead.level.n, "lignende bil", "lignende biler")}</p>
            <h1><button type="button" onClick={() => open(lead.id)}>{lead.name}</button></h1>
            <p className="forside-pris">{kr(lead.p)} <small>{facts(lead)} · {place(lead)}</small></p>
            <button type="button" className="knapp gul" onClick={() => open(lead.id)}>Se bilen →</button>
          </div>)}
      </section>

      <div className="side">
        <section className="puls" aria-label="Markedet nå">
          <button type="button" onClick={() => show({})}><b>{num(cars.length)}</b><span>til salgs</span></button>
          <button type="button" onClick={() => show({ onlyNew: true })}><b>{num(s.fresh)}</b><span>nye siste sju dager</span></button>
          <button type="button" onClick={() => show({ level: "billig", sort: "billigst" })}><b>{num(s.nCheap)}</b><span>minst 8 % under lignende</span></button>
          <button type="button" onClick={() => show({ onlyCut: true, sort: "kutt" })}><b>{num(s.nCut)}</b><span>satt ned i pris</span></button>
        </section>

        <Searches />

        <section className="seksjon to-spalter">
          <div>
            <header className="seksjon-topp"><h2>Nye funn</h2><button type="button" className="lenke" onClick={() => show({ level: "billig", sort: "billigst" })}>Se alle</button></header>
            <p className="dempet under">Siste tre dager, 8–35 % under lignende</p>
            {s.top.length > 1 ? <ol className="rekker">{s.top.slice(1).map((c, i) => <CarRow key={c.id} c={c} no={i + 1} />)}</ol> : <p className="tom">Ingen de siste tre dagene.</p>}
          </div>
          <div>
            <header className="seksjon-topp"><h2>Satt ned i pris</h2><button type="button" className="lenke" onClick={() => show({ onlyCut: true, sort: "kutt" })}>Se alle</button></header>
            <p className="dempet under">Siste sju dager, én bil per modell</p>
            {s.cuts.length ? <ol className="rekker">{s.cuts.map((c, i) => { const k = lastCut(c); return <CarRow key={c.id} c={c} no={i + 1} right={<><b>{pct(k.drop, 1)}</b><small>{kr(k.to)}</small></>} />; })}</ol> : <p className="tom">Ingen de siste sju dagene.</p>}
          </div>
        </section>

        <button type="button" className="ukeslenke" onClick={() => go("ukens")}><strong>Ukens utgave</strong><span>{date(latestIssue(now))} →</span></button>

        <section className="seksjon">
          <header className="seksjon-topp"><h2>Fylker</h2><button type="button" className="lenke" onClick={() => go("kart")}>Kart</button></header>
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
