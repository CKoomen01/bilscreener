import { useState } from "react";
import { useApp } from "../lib/data.js";
import { FUELS, FYLKER, weekly } from "../lib/logic.js";
import { date, dateY, dec, num, pctAbs } from "../lib/format.js";
import { Choice } from "./ui.jsx";
import { TimeChart } from "./Charts.jsx";

const month = m => new Date(`${m}-15T00:00:00Z`).toLocaleDateString("nb-NO", { month: "short", year: "numeric" });
const FLEET = [["el", "Elektrisk", "var(--s1)"], ["bensin", "Bensin", "var(--s2)"], ["diesel", "Diesel", "var(--s3)"], ["annet", "Hybrid og annet", "var(--s4)"]];

export default function Trends() {
  const { trends, market } = useApp();
  const [fy, setFy] = useState("");
  const [fu, setFu] = useState("");
  const [range, setRange] = useState(0);
  const t = trends || { dates: [], series: {} }, from = range ? Math.max(0, t.dates.length - range) : 0, dates = t.dates.slice(from);
  const pick = f => (t.series[`${fy ? FYLKER.indexOf(fy) : "*"}|${fu || "*"}`]?.[f] || []).slice(from);
  const weeks = dates.length ? weekly(dates, dates.map(() => 0)).map(w => w.week) : [];
  const line = (title, f, note) => <TimeChart title={title} note={note} bars labels={weeks.map(date)} longLabels={weeks.map(w => `Uken fra ${dateY(w)}`)} series={[{ id: f, label: title, color: "var(--s1)", values: weekly(dates, pick(f)).map(w => w.value) }]} format={v => num(v)} gapLabel="ingen data" />;
  const fuel = market?.fuel || {}, months = [...new Set([...(fuel.bensin || []), ...(fuel.diesel || [])].map(x => x[0]))].sort(), at = k => { const m = Object.fromEntries(fuel[k] || []); return months.map(x => m[x] ?? null); };
  const fleet = market?.fleet || [], last = fleet.at(-1), sum = last && Object.values(last[1]).reduce((a, b) => a + b, 0), first = fleet[0], sum0 = first && Object.values(first[1]).reduce((a, b) => a + b, 0);
  const power = Object.values(market?.power || {}), pm = [...new Set(power.flatMap(z => (z.monthly || []).map(x => x[0])))].sort();
  return (
    <div className="side">
      <h1 className="tittel">Utvikling</h1>
      <p className="ingress">Øverst vår egen logg av annonsene. Under den hva det koster å kjøre, og hvilke biler som faktisk er på veien.</p>
      {dates.length < 2 ? <p className="beskjed">Loggen starter med den første innhentingen på den nye siden{dates[0] ? `, ${dateY(dates[0])}` : ""}. Grafene for antall biler, nye annonser og prisavslag kommer her når det er minst to dager å vise.</p> : <>
        <div className="sok">
          <Choice label="Fylke" all="Alle" options={FYLKER.map(x => [x, x])} value={fy} onChange={setFy} />
          <Choice label="Drivstoff" all="Alle" options={Object.entries(FUELS).map(([k, [n]]) => [k, n])} value={fu} onChange={setFu} />
          <Choice label="Periode" options={[[30, "30 dager"], [90, "90 dager"], [0, "Alt"]]} value={range} onChange={setRange} />
        </div>
        <p className="fotnote">Loggen starter {dateY(t.dates[0])}. Dager uten fullstendig innhenting er grå, ikke null.</p>
        <div className="grafer">
          <TimeChart title="Biler til salgs" labels={dates.map(date)} longLabels={dates.map(dateY)} series={[{ id: "n", label: "Til salgs", color: "var(--s1)", values: pick("n") }]} format={v => num(v)} gapLabel="ingen data" />
          {line("Nye annonser per uke", "new")}
          {line("Annonser borte per uke", "gone", "Solgt, tatt ned eller utløpt. Finn oppgir ikke hvilken.")}
          {line("Satt ned i pris per uke", "cuts")}
        </div></>}
      <header className="seksjon-topp seksjon"><h2>Hva det koster å kjøre</h2></header>
      <div className="grafer">
        <TimeChart title="Pumpepriser" note="Kroner per liter, landssnitt per måned, SSB tabell 09654." labels={months.map(m => m.slice(0, 4))} longLabels={months.map(month)} series={[{ id: "b", label: "Bensin", color: "var(--s2)", values: at("bensin") }, { id: "d", label: "Diesel", color: "var(--s3)", values: at("diesel") }]} format={(v, ax) => (ax ? num(v) : `${dec(v)} kr/l`)} />
        <TimeChart title="Strømpris" note="Spotpris per måned uten mva og nettleie, før strømstøtte." labels={pm.map(month)} series={power.map((z, i) => ({ id: z.name, label: z.name, color: `var(--s${i + 1})`, values: pm.map(m => z.monthly.find(x => x[0] === m)?.[1] ?? null) }))} format={(v, ax) => (ax ? dec(v, 1) : `${dec(v)} kr/kWh`)} zero />
      </div>
      {last && <section className="seksjon"><header className="seksjon-topp"><h2>Bilene på veien</h2></header>
        <p>Personbiler registrert i de ti fylkene ved utgangen av {last[0]}: {num(sum)}.</p>
        <div className="rulle"><table className="tabell"><thead><tr><th>Drivstoff</th><th className="h">Antall</th><th className="h">Andel {last[0]}</th>{first !== last && <th className="h">Andel {first[0]}</th>}</tr></thead>
          <tbody>{FLEET.filter(([k]) => last[1][k] != null).map(([k, n, farge]) => <tr key={k}><td>{n}</td><td className="h soyle"><i style={{ width: `${(last[1][k] / sum) * 100}%`, background: farge }} /><span>{num(last[1][k])}</span></td><td className="h">{pctAbs(last[1][k] / sum, 1)}</td>{first !== last && <td className="h">{pctAbs(first[1][k] / sum0, 1)}</td>}</tr>)}</tbody></table></div>
        <p className="fotnote">SSB tabell 07849.</p></section>}
    </div>
  );
}
