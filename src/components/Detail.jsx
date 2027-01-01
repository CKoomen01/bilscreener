import { useMemo } from "react";
import { useApp, useDet } from "../lib/data.js";
import { BODY, EX, FUEL, GEAR, MIN_LIKE, SELLER, WD, median, peers } from "../lib/logic.js";
import { daysOut } from "../lib/more.js";
import { date, dateY, daysBetween, km, kr, num, plural, today } from "../lib/format.js";
import { CarImg, Dialog, Ext, Level, SaveButton, facts, place } from "./ui.jsx";
import { Bargain, Cost, Questions, Relist, Vote, Why } from "./Extras.jsx";
import { BuyCheck } from "./Check.jsx";
import { PriceStrip, TimeChart } from "./Charts.jsx";

const RULE = "Samme merke, modell, drivstoff og girkasse, høyst én årsmodell unna og innenfor 25 % på kilometer. Bare biler som ligger ute nå.";

function Peers({ c, list }) {
  const { open } = useApp();
  if (c.ex) return <p className="tom">{EX[c.ex]} sammenlignes ikke med vanlige bruktbiler, fordi prisen betyr noe annet.</p>;
  if (!list.length) return <p className="tom">Ingen lignende biler ligger ute nå. {RULE} Kriteriene utvides ikke, fordi det ville gjort sammenligningen misvisende.</p>;
  const sorted = [...list].sort((a, b) => a.p - b.p), enough = list.length >= MIN_LIKE;
  return (
    <>
      {enough ? <PriceStrip value={c.p} med={median(list.map(p => p.p))} format={kr} peers={list.map(p => ({ id: p.id, v: p.p, label: `${p.y}, ${km(p.km)}` }))} /> : <p>Bare {list.length} lignende {list.length === 1 ? "bil" : "biler"}. Det må være minst {MIN_LIKE} for å kalle prisen billig, normal eller dyr.</p>}
      <div className="rulle lav"><table className="tabell"><thead><tr><th>Bil</th><th className="h">År</th><th className="h">Km</th><th className="h">Pris</th><th>Selger</th><th>Sted</th><th className="h">Lagt ut</th></tr></thead>
        <tbody>{sorted.slice(0, 60).map(p => <tr key={p.id}><td><button type="button" className="lenke" onClick={() => open(p.id)}>{p.name}</button></td><td className="h">{p.y}</td><td className="h">{num(p.km)}</td><td className="h">{kr(p.p)}</td><td>{p.sg === "P" ? "Privat" : "Forhandler"}</td><td>{p.loc || p.fy}</td><td className="h">{date(p.pub)}</td></tr>)}</tbody></table></div>
      <p className="fotnote">{RULE} {list.length > 60 && `Viser de 60 billigste av ${list.length}. `}Utstyr, motor og tilstand påvirker ikke prisnivået. Alt er annonsepriser, ikke salgspriser.</p>
    </>);
}

export default function Detail({ c }) {
  const { close, cars, notes, setNotes, compare, setCompare, go } = useApp();
  const det = useDet([c.id])[c.id];
  const inCompare = compare.includes(c.id), now = today();
  const like = useMemo(() => peers(c, cars), [c, cars]);
  const chart = useMemo(() => {
    const p = c.prices, end = c.gone || now, labels = [], vals = [];
    for (let t = Date.parse(p[0][0]), e = Math.max(Date.parse(end), Date.parse(p.at(-1)[0])); t <= e; t += 864e5) {
      const d = new Date(t).toISOString().slice(0, 10);
      labels.push(d); vals.push(p.filter(x => x[0] <= d).at(-1)[1]);
    }
    return { labels, vals };
  }, [c, now]);
  const days = c.status ? c.days : daysOut(c, now), d = det || {};
  const euLeft = d.eu ? daysBetween(now, d.eu) : null;
  const rows = [
    ["Årsmodell", c.y], ["Kilometer", km(c.km)], ["Drivstoff", FUEL[c.fu]], ["Girkasse", GEAR[c.g]], ["Hjuldrift", WD[c.wd]], ["Karosseri", BODY[c.bo]], ["Effekt", d.hk && `${d.hk} hk`], ["Egenvekt", d.kg && `${num(d.kg)} kg`],
    ["Rekkevidde", c.r && `${num(c.r)} km`], ["Batteri", d.kwh && `${num(d.kwh)} kWh`], ["Tilhengervekt", d.trailer && `${num(d.trailer)} kg`], ["Bagasjerom", d.boot && `${num(d.boot)} liter`], ["Seter", d.seats], ["Farge", d.color],
    ["Eiere", d.owners], ["Førstegangsregistrert", d.reg1 && (d.reg1.length >= 10 ? dateY(d.reg1) : d.reg1)], ["Neste EU-kontroll", d.eu && `${dateY(d.eu)}${euLeft < 0 ? " (utløpt)" : ""}`], [d.omreg % 100 && c.p % 100 === d.omreg % 100 ? "Omregistrering, med i prisen" : "Omregistrering", d.omreg && kr(d.omreg)], ["Garanti", c.w && `${c.w} måneder`], ["Selger", c.org || SELLER[c.sg]], ["Bilen står i", d.country && d.country !== "Norge" && d.country],
  ].filter(([, v]) => v);
  return (
    <Dialog label={c.name} className="detalj" onClose={close}>
      <button type="button" className="lukk" onClick={close} aria-label="Lukk">×</button>
      <div className="detalj-bilde"><CarImg c={c} /></div>
      <div className="detalj-hode">
        <p className="stikk">{place(c)}</p>
        <h2>{c.name}</h2>
        <p className="ingress">{facts(c)}</p>
        <p className="detalj-pris"><strong>{kr(c.p)}</strong>{c.status ? <span className="nivaa solgt">Borte fra Finn {dateY(c.gone)}</span> : <Level c={c} />}</p>
        {c.level?.sus && <p className="varsel">Prisen er mer enn halvparten under lignende biler. Det er oftere en feil i annonsen, en skjult skade eller forsøk på svindel enn et kupp. Betal aldri noe før du har sett bilen og sjekket eier og pant.</p>}
        {!c.status && !c.level?.sus && c.level?.med && <p>Medianen for {plural(c.level.n, "lignende bil", "lignende biler")} er {kr(c.level.med)}.</p>}
        {c.status && <p>Annonsen er borte. Det betyr ikke nødvendigvis at bilen er solgt, og vi vet ikke hva den i så fall gikk for.</p>}
        {c.miss && !c.status && <p>Bilen var ikke med i siste innhenting. Den kan være solgt eller tatt ned.</p>}
        {c.also?.length > 0 && <p>Samme bil ligger også i {plural(c.also.length, "annonse", "annonser")} til. Her vises den billigste.</p>}
        <div className="knapper"><Ext c={c} /><SaveButton id={c.id} text />
          <button type="button" className="knapp lys" aria-pressed={inCompare} onClick={() => setCompare(l => (inCompare ? l.filter(x => x !== c.id) : [...l, c.id]))}>{inCompare ? "Fjern fra sammenligning" : "Sammenlign"}</button>
          {inCompare && compare.length > 1 && <button type="button" className="lenke" onClick={() => go("sammenlign")}>Se {compare.length} side om side</button>}</div>
        <Vote id={c.id} />
        <Relist c={c} />
      </div>

      <section><h3>Mot lignende biler</h3><Peers c={c} list={like} /></section>
      {!c.status && <Why c={c} det={det} like={like} />}
      <Bargain c={c} det={det} />

      <section><h3>Prishistorikk</h3>
        {c.prices.length > 1
          ? <TimeChart title="Annonsepris" step labels={chart.labels.map(date)} longLabels={chart.labels.map(dateY)} series={[{ id: "p", label: "Pris", color: "var(--s1)", values: chart.vals }]} format={(v, ax) => (ax ? `${num(v / 1000)}k` : kr(v))} height={190} />
          : <p>Prisen har vært {kr(c.p)} så lenge vi har fulgt annonsen.</p>}
        {days != null && <p>Lagt ut {dateY(c.relist?.pub || c.pub)}. {plural(days, "dag", "dager")} {c.status ? "til den ble borte" : "ute"}.</p>}
      </section>

      <Cost c={c} det={det} />

      <section><h3>Fakta</h3>
        <dl className="fakta">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {!c.chk && <p className="fotnote">Annonsesiden er ikke lest ennå, så utstyr, EU-kontroll og merknader om skade mangler. Nye annonser leses først.</p>}
        {d.ord?.length > 0 && <p><span className="dempet">Nevnt i annonsen: </span>{d.ord.map(o => <span key={o} className="merke">{o}</span>)}</p>}
        {d.eq?.length > 0 && <details className="flere"><summary>{plural(d.eq.length, "utstyrspunkt", "utstyrspunkter")}</summary><p className="fotnote">{d.eq.join(", ")}</p></details>}
      </section>

      {!c.status && <Questions key={c.id} c={c} det={det} />}

      {!c.status && <BuyCheck c={c} det={det} />}

      <section><h3><label htmlFor="notat">Notat</label></h3><textarea id="notat" rows="3" value={notes[c.id] || ""} placeholder="Inntrykk, avtaler, ting å sjekke …" onChange={e => setNotes(s => ({ ...s, [c.id]: e.target.value }))} /><p className="fotnote">Lagres bare i denne nettleseren.</p></section>
    </Dialog>
  );
}
