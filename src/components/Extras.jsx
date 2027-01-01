// Delene i bilvisningen: stemme, forhandlingsrom, lagt ut på nytt, kostnad og spørsmål til selger.
import { useState } from "react";
import { useApp } from "../lib/data.js";
import { generate } from "../lib/gemini.js";
import { runningCost, yearStep } from "../lib/kost.js";
import { VOTES, bargaining } from "../lib/more.js";
import { baseQuestions, questionPrompt } from "../lib/questions.js";
import { costsStore, profileStore, questionsStore, settingsStore, useStore } from "../lib/store.js";
import { date, dateY, dec, kr, num, pct, today } from "../lib/format.js";
import { Markdown } from "./ui.jsx";

const ROOM = { godt: "Godt rom for å by under", noe: "Noe rom for å by under", lite: "Lite rom for å by under" };

export function Vote({ id }) {
  const { votes, setVote, partner } = useApp();
  return (
    <div className="stemme">
      <div className="valg" role="group" aria-label="Din mening">{Object.entries(VOTES).map(([v, t]) => <button type="button" key={v} aria-pressed={votes[id] === v} onClick={() => setVote(id, v)}>{t}</button>)}</div>
      {partner && <span className="dempet">{partner.name || "Den andre"}: {partner.votes[id] ? VOTES[partner.votes[id]].toLowerCase() : "ikke svart"}</span>}
    </div>);
}

export function Bargain({ c, det }) {
  const { cars, gone } = useApp();
  const b = bargaining(c, det, cars, gone, today());
  if (!b) return null;
  return (
    <section><h3>Forhandlingsrom</h3>
      <p className={`rom ${b.room}`}><b>{ROOM[b.room]}</b></p>
      <ul className="grunner">{b.why.map(w => <li key={w.text} className={w.p > 0 ? "for" : w.p < 0 ? "mot" : ""}>{w.text}</li>)}</ul>
      <p className="fotnote">En pekepinn ut fra annonsene, ikke et råd om bud. Vi vet ikke hvor mange som er interessert, eller hva selger godtar.</p>
    </section>);
}

export const Relist = ({ c }) => c.relist ? <p className="varsel">Lagt ut på nytt. Samme bil lå ute fra {dateY(c.relist.pub)} og ble borte rundt {date(c.relist.gone).replace(/\.$/, "")}. Da kostet den {kr(c.relist.price)}, {c.relist.price === c.prices[0][1] ? "det samme som da den nye annonsen kom" : `så den nye annonsen startet ${pct(c.prices[0][1] / c.relist.price - 1, 1)}`}.</p> : null;

export function Cost({ c, det }) {
  const { cars, market, setProfileOpen } = useApp();
  const [P] = useStore(profileStore);
  const [C] = useStore(costsStore);
  const year = +today().slice(0, 4), r = runningCost(c, det, P, C, market, year), step = c.status ? null : yearStep(c, cars);
  return (
    <section><h3>Hva den koster å bruke</h3>
      {!r ? <p className="tom">{market ? "Mangler drivstofftype eller energipris, så kostnaden kan ikke regnes ut." : "Henter energipriser …"}</p> : <>
        <p className="kostnad"><strong>{kr(Math.round(r.month / 50) * 50)}</strong> i måneden, {dec(r.perKm, 2)} kr per km med {num(P.kmYear)} km i året</p>
        <dl className="fakta">{r.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{kr(v)}</dd></div>)}<div><dt><b>Sum per år</b></dt><dd><b>{kr(r.total)}</b></dd></div></dl>
        <p className="fotnote">Forbruk {[r.use.l > 0 && `${dec(r.use.l, 1)} l`, r.use.kwh > 0 && `${dec(r.use.kwh, 1)} kWh`].filter(Boolean).join(" og ")} per 100 km, {r.use.known ? "typisk for modellen gjennom året" : "anslått fra vekt, effekt og drivstoff"}. Forsikring, service og reparasjoner er grove anslag. Lån og verditap er ikke med, og kostnaden påvirker ikke prisnivået.</p>
      </>}
      {step && <p>Samme modell som er ett år eldre koster i dag {step.diff > 0 ? `${kr(Math.round(step.diff / 1000) * 1000)} mindre` : "omtrent like mye eller mer"}. Medianen er regnet av {step.n} og {step.m} biler.{step.diff > 0 && " Det gir en pekepinn på hva et år til koster i verdi."}</p>}
      <div className="knapper"><button type="button" className="knapp lys" onClick={() => setProfileOpen(true)}>Endre kjøreprofilen</button></div>
    </section>);
}

export function Questions({ c, det }) {
  const { setSettingsOpen, cars, gone } = useApp();
  const [settings] = useStore(settingsStore);
  const [saved, setSaved] = useStore(questionsStore);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const own = baseQuestions(c, det, today()), ai = saved[c.id];
  const ask = async () => {
    setBusy(true); setMsg("");
    try {
      const r = await generate(questionPrompt(c, det, own, bargaining(c, det, cars, gone, today())));
      setSaved(s => Object.fromEntries([[c.id, { text: r.text, at: today(), price: c.p }], ...Object.entries(s).filter(([k]) => k !== c.id)].slice(0, 80)));
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const copy = () => navigator.clipboard?.writeText(ai ? ai.text.replace(/\*\*/g, "") : own.map(q => `- ${q}`).join("\n")).then(() => setCopied(true));
  return (
    <section><h3>Spørsmål til selger</h3>
      <ul className="punkter">{own.map(q => <li key={q}>{q}</li>)}</ul>
      {ai && <><h4 className="liten-tittel">Forslag fra Gemini</h4><Markdown text={ai.text} /><p className="fotnote">Laget {date(ai.at)} ut fra fakta i annonsen. Det kan ta feil om modellen.{ai.price !== c.p && " Prisen er endret siden da."}</p></>}
      <div className="knapper">
        {settings.apiKey ? <button type="button" className="knapp" disabled={busy} onClick={ask}>{busy ? "Lager spørsmål …" : ai ? "Lag på nytt" : "Lag flere med KI"}</button>
          : <button type="button" className="knapp lys" onClick={() => setSettingsOpen(true)}>Legg inn Gemini-nøkkel for KI-spørsmål</button>}
        <button type="button" className="lenke" onClick={copy}>{copied ? "Kopiert" : "Kopier"}</button>
      </div>
      {msg && <p role="alert">{msg}</p>}
    </section>);
}
