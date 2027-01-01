import { useApp, useDet } from "../lib/data.js";
import { checklist, progress } from "../lib/sjekk.js";
import { checkStore, useStore } from "../lib/store.js";
import { today } from "../lib/format.js";
import { CarRow } from "./ui.jsx";

/** Kjøpssjekken i bilvisningen. Vises når bilen er lagret. */
export function BuyCheck({ c, det }) {
  const { saved } = useApp();
  const [all, setAll] = useStore(checkStore);
  const done = all[c.id] || [], on = saved.includes(c.id) || c.also?.some(x => saved.includes(x));
  if (!on && !done.length) return <section><h3>Kjøpssjekk</h3><p>Lagre bilen, så får du en sjekkliste tilpasset den.</p></section>;
  const groups = checklist(c, det, today()), p = progress(groups, done);
  const toggle = id => setAll(s => { const l = s[c.id] || [], n = l.includes(id) ? l.filter(x => x !== id) : [...l, id]; const { [c.id]: _, ...rest } = s; return n.length ? { ...rest, [c.id]: n } : rest; });
  return (
    <section id="sjekk"><h3>Kjøpssjekk</h3>
      <p>{p.done} av {p.all} gjort. Registreringsnummeret står ofte i annonsen. Ellers spør du selgeren.</p>
      {groups.map(g => <fieldset key={g.title} className="sjekk"><legend>{g.title}</legend>{g.items.map(i => (
        <div key={i.id}><label><input type="checkbox" checked={done.includes(i.id)} onChange={() => toggle(i.id)} /><span>{i.text}</span></label>{i.link && <a className="lenke" href={i.link} target="_blank" rel="noreferrer">{i.linkText} ↗</a>}</div>))}</fieldset>)}
      <p className="fotnote">Lagres bare i denne nettleseren.</p>
    </section>);
}

/** Hvor langt du er kommet med hver lagrede bil. */
export function CheckList({ cars }) {
  const [all] = useStore(checkStore);
  const list = cars.slice(0, 60), det = useDet(list.map(c => c.id));
  if (!list.length) return null;
  return (
    <section className="seksjon"><header className="seksjon-topp"><h2>Kjøpssjekk</h2></header>
      <p>Åpne en bil for å krysse av.</p>
      <ol className="rekker">{list.map((c, i) => { const p = progress(checklist(c, det[c.id], today()), all[c.id]); return <CarRow key={c.id} c={c} no={i + 1} right={<><b>{p.done} av {p.all}</b><small>{p.done === p.all ? "ferdig" : "gjort"}</small></>} />; })}</ol>
    </section>);
}
