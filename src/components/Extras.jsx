// Delene i bilvisningen: stemme, forhandlingsrom, lagt ut på nytt, kostnad og spørsmål til selger.
import { useState } from "react";
import { useApp } from "../lib/data.js";
import { generate } from "../lib/gemini.js";
import { owning, runningCost, yearStep } from "../lib/kost.js";
import { explain } from "../lib/forklar.js";
import { VOTES, bargaining } from "../lib/more.js";
import { baseQuestions, questionPrompt } from "../lib/questions.js";
import { costsStore, profileStore, questionsStore, settingsStore, useStore } from "../lib/store.js";
import { date, dateY, dec, kr, num, pct, today } from "../lib/format.js";
import { Markdown } from "./ui.jsx";

const ROOM = { godt: "Godt", noe: "Noe", lite: "Lite" };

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
      <p className="fotnote">Pekepinn ut fra annonsene, ikke et råd om bud.</p>
    </section>);
}

export function Why({ c, det, like }) {
  const x = explain(c, det, like);
  if (!x) return null;
  return (
    <section><h3>Forskjeller fra lignende</h3>
      <p>{x.sum}</p>
      {x.rows.length > 0 && <ul className="grunner pris">{x.rows.map(r => <li key={r.text} className={r.p < 0 ? "ned" : "opp"}>{r.text}</li>)}</ul>}
      <p className="fotnote">{x.rows.length > 0 && "Pilene viser om det vanligvis trekker prisen ned eller opp. "}{x.missing.length > 0 && `Ukjent: ${x.missing.join(", ")}. `}Utstyr er det selgeren har krysset av.</p>
    </section>);
}

export const Relist = ({ c }) => c.relist ? <p className="varsel">Lagt ut på nytt. Forrige annonse: {dateY(c.relist.pub)} til {date(c.relist.gone).replace(/\.$/, "")}, {kr(c.relist.price)}{c.relist.price === c.prices[0][1] ? ", samme pris" : ` (${pct(c.prices[0][1] / c.relist.price - 1, 1)} i den nye)`}.</p> : null;

export function Cost({ c, det }) {
  const { cars, market, setProfileOpen } = useApp();
  const [P] = useStore(profileStore);
  const [C] = useStore(costsStore);
  const year = +today().slice(0, 4), r = runningCost(c, det, P, C, market, year), step = c.status ? null : yearStep(c, cars), own = r && !c.status && !c.ex ? owning(c, r, cars, P) : null, t = v => kr(Math.round(v / 1000) * 1000);
  return (
    <section><h3>Kostnad</h3>
      {!r ? <p className="tom">{market ? "Mangler drivstofftype eller energipris, så kostnaden kan ikke regnes ut." : "Henter energipriser …"}</p> : <>
        <p className="kostnad"><strong>{kr(Math.round(r.month / 50) * 50)}</strong> i måneden, {dec(r.perKm, 2)} kr per km med {num(P.kmYear)} km i året</p>
        <dl className="fakta">{r.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{kr(v)}</dd></div>)}<div><dt><b>Sum per år</b></dt><dd><b>{kr(r.total)}</b></dd></div></dl>
        <p className="fotnote">{[r.use.l > 0 && `${dec(r.use.l, 1)} l`, r.use.kwh > 0 && `${dec(r.use.kwh, 1)} kWh`].filter(Boolean).join(" og ")} per 100 km, {r.use.known ? "typisk for modellen" : "anslått fra vekt og effekt"}. Forsikring, service og reparasjoner er grove anslag.</p>
      </>}
      {own && <div className="eie"><h4 className="liten-tittel">Tre år med verdifall</h4>
        {own.total == null ? <p className="dempet">For få eldre biler til å anslå verdifallet.</p> : <>
          <p className="kostnad"><strong>{kr(Math.round(own.month / 50) * 50)}</strong> i måneden</p>
          <dl className="fakta"><div><dt>Bruk i tre år</dt><dd>{t(r.total * 3)}</dd></div><div><dt>Verdifall, anslag</dt><dd>{t(own.d.loss)}</dd></div>{own.l && <div><dt>Renter</dt><dd>{t(own.l.interest)}</dd></div>}<div><dt><b>Sum for tre år</b></dt><dd><b>{t(own.total)}</b></dd></div></dl>
          <details className="flere"><summary>Slik er verdifallet regnet</summary><p className="fotnote">Dagens annonsepriser: {own.d.m} biler fra {own.d.year} mot {own.d.n} fra {c.y}{own.d.gap !== 3 && ", regnet om til tre år"}.{own.d.ratio === 1 && " De eldre er ikke billigere nå, så fallet er satt til null."}{own.d.kmGap > 0 && ` Årsmodeller som er tre år eldre, har gått rundt ${num(Math.round(own.d.kmGap / 1000) * 1000)} km lenger. Du kjører ${num(P.kmYear * 3)} km på tre år.`}</p></details></>}
        {own.l && <p>Lån på {t(own.l.debt)}: {kr(Math.round(own.l.pay / 10) * 10)} i måneden i {num(P.years)} år med {dec(P.rate, 1)} % rente. Restgjeld etter tre år: {t(own.l.left)}.</p>}
      </div>}
      {step && !own?.d && <p>Ett år eldre koster i dag {step.diff > 0 ? `${kr(Math.round(step.diff / 1000) * 1000)} mindre` : "like mye eller mer"}. Median av {step.n} og {step.m} biler.</p>}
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
      {ai && <><h4 className="liten-tittel">Forslag fra Gemini</h4><Markdown text={ai.text} /><p className="fotnote">Laget av KI {date(ai.at)} Kan ta feil.{ai.price !== c.p && " Prisen er endret siden da."}</p></>}
      <div className="knapper">
        {settings.apiKey ? <button type="button" className="knapp" disabled={busy} onClick={ask}>{busy ? "Lager spørsmål …" : ai ? "Lag på nytt" : "Lag flere med KI"}</button>
          : <button type="button" className="knapp lys" onClick={() => setSettingsOpen(true)}>Flere med KI (krever nøkkel)</button>}
        <button type="button" className="lenke" onClick={copy}>{copied ? "Kopiert" : "Kopier"}</button>
      </div>
      {msg && <p role="alert">{msg}</p>}
    </section>);
}
