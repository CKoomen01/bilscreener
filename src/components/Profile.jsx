import { useState } from "react";
import { useApp } from "../lib/data.js";
import { energy } from "../lib/kost.js";
import { DEFAULT_COSTS, DEFAULT_PROFILE, costsStore, profileStore, useStore } from "../lib/store.js";
import { dec } from "../lib/format.js";
import { Choice, Dialog, Toggle } from "./ui.jsx";

const show = v => (v == null ? "" : String(v).replace(".", ","));
function Field({ label, value, onChange, hint, max = 1e6 }) {
  const [t, setT] = useState(null);
  const done = () => { if (t != null) { const v = t.trim() === "" ? null : Number(t.replace(/\s/g, "").replace(",", ".")); if (v == null || (v >= 0 && v <= max)) onChange(v); } setT(null); };
  return <label>{label}<input inputMode="decimal" value={t ?? show(value)} placeholder={hint} onChange={e => setT(e.target.value)} onBlur={done} onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()} /></label>;
}

export default function Profile({ onClose }) {
  const { market } = useApp();
  const [P, setP] = useStore(profileStore);
  const [C, setC] = useStore(costsStore);
  // Tomt felt går tilbake til standardverdien
  const p = k => v => setP(s => ({ ...s, [k]: v ?? DEFAULT_PROFILE[k] })), c = k => v => setC(s => ({ ...s, [k]: v ?? DEFAULT_COSTS[k] }));
  const E = energy(market, P, C);
  return (
    <Dialog label="Kjøreprofil" className="smal bred" onClose={onClose}>
      <button type="button" className="lukk" onClick={onClose} aria-label="Lukk">×</button>
      <h2>Kjøreprofil</h2>
      <p>Brukes bare til å vise hva hver bil koster å bruke og eie. Prisnivået er det samme uansett hva du velger her.</p>
      <div className="rad felter"><Field label="Km i året" value={P.kmYear} max={150000} onChange={v => p("kmYear")(v ? Math.max(1000, v) : null)} /><Field label="Landevei, prosent" value={P.highway} max={100} onChange={p("highway")} /><Field label="Turer Stavanger–Bergen i året, tur-retur" value={P.sbTrips} max={300} onChange={p("sbTrips")} /><Field label="Bompasseringer i måneden" value={P.tollMonth} max={600} onChange={p("tollMonth")} /></div>
      <div className="brytere"><Toggle on={P.homeCharge} set={p("homeCharge")}>Kan lade hjemme</Toggle></div>
      {P.homeCharge && <><Choice label="Strømområde" options={[["NO2", "Sørvest"], ["NO1", "Østlandet"], ["NO5", "Vest"]]} value={P.zone} onChange={p("zone")} />
        <Choice label="Strømavtale" options={[["spot", "Spotpris med strømstøtte"], ["norgespris", "Norgespris"]]} value={P.tariff} onChange={p("tariff")} />
        <div className="rad felter"><Field label="Andel ladet hjemme, prosent" value={P.homeShare} max={100} onChange={p("homeShare")} /></div></>}
      <div className="brytere"><Toggle on={P.loan} set={p("loan")}>Jeg låner til bilen</Toggle></div>
      {P.loan && <><div className="rad felter"><Field label="Egenkapital, prosent" value={P.equity} max={100} onChange={p("equity")} /><Field label="Rente, prosent i året" value={P.rate} max={40} onChange={p("rate")} /><Field label="Nedbetalingstid, år" value={P.years} max={15} onChange={v => p("years")(v ? Math.max(1, v) : null)} /></div>
        <p className="fotnote">Tallene er eksempler til du skriver inn tilbudet fra din egen bank. Gebyrer er ikke med.</p></>}
      <p className="fotnote">Nå regnes det med {E.bensin ? `${dec(E.bensin)} kr per liter bensin, ${dec(E.diesel)} kr per liter diesel` : "ukjent drivstoffpris"}{E.home != null && P.homeCharge ? ` og ${dec(E.home)} kr per kWh hjemme, med nettleie` : ""}.</p>
      <details className="flere"><summary>Endre prisene det regnes med</summary>
        <div className="rad felter"><Field label="Bensin, kr per liter" value={C.bensin} hint={show(E.bensin)} onChange={c("bensin")} /><Field label="Diesel, kr per liter" value={C.diesel} hint={show(E.diesel)} onChange={c("diesel")} /><Field label="Nettleie, kr per kWh" value={C.grid} onChange={c("grid")} /><Field label="Hurtiglading, kr per kWh" value={C.fastCharge} onChange={c("fastCharge")} />
          <Field label="Bergen én vei, bensin og diesel" value={C.tripFossil} onChange={c("tripFossil")} /><Field label="Bergen én vei, elbil" value={C.tripEl} onChange={c("tripEl")} /><Field label="Bompassering, bensin og diesel" value={C.tollFossil} onChange={c("tollFossil")} /><Field label="Bompassering, elbil" value={C.tollEl} onChange={c("tollEl")} />
          <Field label="Forsikring, fast del i året" value={C.insBase} onChange={c("insBase")} /><Field label="Forsikring, prosent av bilens pris" value={C.insPct} max={20} onChange={c("insPct")} /><Field label="Dekk, kr per km" value={C.tiresKm} max={5} onChange={c("tiresKm")} /></div>
        <p className="fotnote">Ferje, bom, hurtiglading, forsikring og dekk er anslag du bør rette til dine egne priser.</p></details>
      <div className="knapper"><button type="button" className="knapp" onClick={onClose}>Ferdig</button><button type="button" className="lenke" onClick={() => { setP(DEFAULT_PROFILE); setC(DEFAULT_COSTS); }}>Tilbake til standard</button></div>
    </Dialog>
  );
}
