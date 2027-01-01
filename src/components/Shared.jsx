import { useState } from "react";
import { useApp } from "../lib/data.js";
import { agree } from "../lib/more.js";
import { newCode } from "../lib/shared.js";
import { Dialog, CarRow } from "./ui.jsx";
import { Vote } from "./Extras.jsx";

export function SharedSetup() {
  const { shared, setShared, syncState } = useApp();
  const [name, setName] = useState(shared.name);
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}${window.location.pathname}#bli-med/${shared.code}`;
  if (!shared.code) return (
    <section className="seksjon"><header className="seksjon-topp"><h2>Del listen med én til</h2></header>
      <p>Dere svarer ja, kanskje eller nei hver for dere, og siden viser hvor dere er enige. Notater deles ikke.</p>
      <form className="felter" onSubmit={e => { e.preventDefault(); setShared({ code: newCode(), slot: "a", name: name.trim() }); }}><label>Navnet ditt<input value={name} maxLength={30} required onChange={e => setName(e.target.value)} /></label><button className="knapp">Lag felles liste</button></form>
    </section>);
  return (
    <section className="seksjon"><header className="seksjon-topp"><h2>Felles liste</h2></header>
      <p>{syncState === "feil" ? "Fikk ikke kontakt med den felles listen. Svarene dine er lagret her og sendes når det virker igjen." : "Listen er delt og oppdateres av seg selv."}{shared.slot === "a" && " Send lenken til den du vil dele med. Alle som har lenken kan se listen, så ikke legg den ut noe sted."}</p>
      <div className="knapper">{shared.slot === "a" && <button type="button" className="knapp" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? "Lenken er kopiert" : "Kopier lenken"}</button>}
        <button type="button" className="lenke" onClick={() => window.confirm("Slutte å dele? Svarene dine blir liggende i denne nettleseren.") && setShared(s => ({ ...s, code: "", slot: "" }))}>Slutt å dele</button></div>
    </section>);
}

const GROUPS = [["enige", "Dere er enige"], ["uenige", "Dere er uenige"], ["venter", "Mangler svar"], ["nei", "Nei takk"]];
export function SharedLists() {
  const { votes, partner, saved, byId } = useApp();
  const g = agree(votes, partner.votes, saved, partner.saved);
  return GROUPS.map(([k, t]) => { const l = g[k].map(id => byId.get(id)).filter(Boolean); return l.length > 0 && (
    <section className="seksjon" key={k}><header className="seksjon-topp"><h2>{t}</h2><span className="dempet">{l.length}</span></header>
      <ol className="rekker felles">{l.map((h, i) => <li key={h.id}><ol><CarRow c={h} no={i + 1} /></ol><Vote id={h.id} /></li>)}</ol></section>); });
}

export function Join({ code, onDone }) {
  const { shared, setShared } = useApp();
  const [name, setName] = useState(shared.name);
  return (
    <Dialog label="Bli med i felles liste" className="smal" onClose={onDone}>
      <h2>Bli med i felles liste</h2>
      <p>Du er invitert til å dele billisten. Dere ser hverandres svar og lagrede biler, men ikke notater.{shared.code && " Den felles listen du er med i nå, blir erstattet."}</p>
      <form className="felter" onSubmit={e => { e.preventDefault(); setShared({ code, slot: "b", name: name.trim() }); onDone(); }}><label>Navnet ditt<input value={name} maxLength={30} required autoFocus onChange={e => setName(e.target.value)} /></label><button className="knapp">Bli med</button></form>
      <div className="knapper"><button type="button" className="lenke" onClick={onDone}>Nei takk</button></div>
    </Dialog>);
}
