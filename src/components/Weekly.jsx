import { useState } from "react";
import { useApp } from "../lib/data.js";
import { addDays, date, dateY, kr, num, pct, pctAbs, plural } from "../lib/format.js";
import { CarImg, CarRow, Photo, facts, photoFor } from "./ui.jsx";

const named = c => ({ ...c, name: `${c.mk} ${c.md || ""}`.trim() });

export default function Weekly() {
  const { weeks, open, byId } = useApp();
  const [i, setI] = useState(0);
  if (!weeks) return <div className="side"><p className="tom" role="status">Henter ukens utgave …</p></div>;
  const u = weeks[i];
  if (!u) return <div className="side"><h1 className="tittel">Ukens utgave</h1><p className="ingress">Den første utgaven kommer søndag.</p></div>;
  const finds = u.finds.map(named), cuts = u.topCuts.map(named), find = finds[0], no = weeks.length - i;
  const text = [
    u.fresh > 0 && `${u.partial ? "Minst " : ""}${plural(u.fresh, "bil", "biler")} ble lagt ut i løpet av uken, og ${num(u.cheap)} av dem ligger klart under lignende biler.`,
    u.cuts > 0 && `${num(u.cuts)} selgere satte ned prisen.`,
    !u.partial && u.gone > 0 && `${plural(u.gone, "annonse", "annonser")} forsvant${u.days != null ? `, og halvparten av dem hadde ligget ute i ${num(u.days)} dager eller mindre` : ""}.`,
  ].filter(Boolean);
  return (
    <>
      <section className="forside utgave">
        <Photo id={photoFor(find?.fy, no)} className="forside-bilde" eager />
        <div className="forside-tekst"><p className="stikk">Utgave {no}, {dateY(u.day)}</p><h1>Ukens utgave</h1><p className="ingress">{date(u.from)} til {date(u.to)} i ti fylker</p></div>
      </section>
      <div className="side">
        <nav className="bla" aria-label="Utgaver"><button type="button" className="lenke" disabled={i >= weeks.length - 1} onClick={() => setI(i + 1)}>← Forrige uke</button><button type="button" className="lenke" disabled={!i} onClick={() => setI(i - 1)}>Neste uke →</button></nav>
        <p className="ukestekst">{text.join(" ") || "Det finnes ingen data fra denne uken."}</p>
        {find && (
          <article className="ukesfunn"><button type="button" disabled={!byId.has(find.id)} onClick={() => open(find.id)} aria-label={find.name}><CarImg c={find} /></button>
            <div><h2>Ukens funn</h2><h3><button type="button" disabled={!byId.has(find.id)} onClick={() => open(find.id)}>{find.name}</button></h3><p>{facts(find)} · {find.loc || find.fy}</p><p>Prisen var {kr(find.p)} da utgaven kom. Det er {pctAbs(find.level.diff)} under medianen for {plural(find.level.n, "lignende bil", "lignende biler")}. Spør om skader og servicehistorikk før du drar for å se den.</p></div></article>)}
        <div className="seksjon to-spalter">
          <div><header className="seksjon-topp"><h2>Flere gode funn</h2></header>{finds.length > 1 ? <ol className="rekker">{finds.slice(1).map((c, n) => <CarRow key={c.id} c={c} no={n + 1} />)}</ol> : <p className="tom">Ingen flere denne uken.</p>}</div>
          <div><header className="seksjon-topp"><h2>Største prisavslag</h2></header>{cuts.length ? <ol className="rekker">{cuts.map((c, n) => <CarRow key={c.id} c={c} no={n + 1} right={<><b>{pct(c.drop, 1)}</b><small>{kr(c.p)}</small></>} />)}</ol> : <p className="tom">Ingen denne uken.</p>}</div>
        </div>
        <section className="seksjon"><header className="seksjon-topp"><h2>Forsvant raskest</h2></header>
          {u.fast.length ? <div className="rulle"><table className="tabell"><thead><tr><th>Modell</th><th className="h">Dager ute, median</th><th className="h">Annonser borte</th></tr></thead><tbody>{u.fast.map(m => <tr key={m.mk + m.md}><td>{m.mk} {m.md}</td><td className="h">{num(m.days)}</td><td className="h">{num(m.n)}</td></tr>)}</tbody></table></div>
            : <p className="tom">{u.partial ? "Dette kan først vises når siden har fulgt annonsene i en hel uke." : "For få annonser forsvant til å sammenligne modeller."}</p>}</section>
        <p className="fotnote">Ny utgave hver søndag. Den lages én gang og endres ikke siden. {u.partial ? "Denne utgaven er laget av biler som fortsatt lå ute. Annonser som kom og forsvant i løpet av uken, er ikke med." : u.covered < 7 ? `Det finnes fullstendige data fra ${u.covered} av 7 dager.` : ""} En annonse som forsvinner er ikke nødvendigvis en solgt bil.</p>
      </div>
    </>
  );
}
