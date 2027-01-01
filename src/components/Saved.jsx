import { useState } from "react";
import { useApp } from "../lib/data.js";
import { date, kr, plural } from "../lib/format.js";
import { SYNC_URL } from "../config.js";
import { CarCard, CarRow } from "./ui.jsx";
import { CheckList } from "./Check.jsx";
import { SharedLists, SharedSetup } from "./Shared.jsx";

export function ListTabs({ at }) {
  const { compare } = useApp();
  return <nav className="under-meny" aria-label="Lagret">{[["lagret", "Biler"], ["sammenlign", `Side om side${compare.length ? ` (${compare.length})` : ""}`], ["rute", "Visningsrute"]].map(([t, n]) => <a key={t} href={`#${t}`} aria-current={at === t ? "page" : undefined}>{n}</a>)}</nav>;
}

export default function Saved() {
  const { saved, byId, go, toggleSaved, notes, partner, gone: ended } = useApp();
  const [copied, setCopied] = useState(false);
  const list = saved.map(id => byId.get(id)).filter(Boolean), active = list.filter(c => !c.status), over = list.filter(c => c.status);
  const lost = ended ? saved.filter(id => !byId.has(id)) : [];
  const code = JSON.stringify(saved);
  return (
    <div className="side">
      <ListTabs at="lagret" />
      <h1 className="tittel">Lagret</h1>
      {partner ? <SharedLists /> : <>
        {!saved.length && <p className="ingress">Trykk på hjertet på en bil for å samle den her. <button type="button" className="lenke" onClick={() => go("biler")}>Se bilene</button></p>}
        {active.length > 0 && <ol className="kortliste">{active.map((c, i) => <CarCard key={c.id} c={c} no={i + 1} />)}</ol>}
        {active.some(c => notes[c.id]) && <ul className="notater">{active.filter(c => notes[c.id]).map(c => <li key={c.id}><b>{c.name}</b> {notes[c.id]}</li>)}</ul>}
        {over.length > 0 && <section className="seksjon"><header className="seksjon-topp"><h2>Borte fra Finn</h2></header><ol className="rekker">{over.map((c, i) => <CarRow key={c.id} c={c} no={i + 1} right={<><b>{date(c.gone)}</b><small>siste pris {kr(c.p)}</small></>} />)}</ol></section>}
      </>}
      <CheckList cars={active} />
      {SYNC_URL && <SharedSetup />}
      {lost.length > 0 && <p className="fotnote">{plural(lost.length, "lagret bil", "lagrede biler")} ligger ikke ute lenger, eller er utenfor de ti fylkene. <button type="button" className="lenke" onClick={() => lost.forEach(toggleSaved)}>Fjern</button></p>}
      {saved.length > 0 && (
        <section className="seksjon"><header className="seksjon-topp"><h2>På e-post</h2></header>
          <p>Listen ligger bare i denne nettleseren. Vil du ha beskjed når en av dem endrer pris eller forsvinner, kopierer du koden og limer den inn som secret med navnet LAGREDE på GitHub. Gjør det på nytt når listen endres.</p>
          <div className="knapper"><button type="button" className="knapp lys" onClick={() => navigator.clipboard.writeText(code).then(() => setCopied(true))}>{copied ? "Kopiert" : "Kopier koden"}</button><a className="lenke" href="https://github.com/CKoomen01/bilscreener/settings/secrets/actions" target="_blank" rel="noreferrer">Åpne secrets på GitHub ↗</a></div>
        </section>)}
    </div>
  );
}
