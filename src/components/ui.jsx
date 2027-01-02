import { useEffect, useRef } from "react";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { useApp } from "../lib/data.js";
import { EX, FUEL, GEAR, LEVEL, finnUrl, imgUrl, lastCut } from "../lib/logic.js";
import { priceMove } from "../lib/folg.js";
import { date, km, kr, pct, pctAbs } from "../lib/format.js";

export const bilder = Object.values(import.meta.glob("../bilder.json", { eager: true, import: "default" }))[0] || {};
export const slug = fy => (fy || "").toLowerCase().replaceAll("ø", "o");
/** Bilde fra fylket bilen står i, ellers et av forsidebildene. */
export const photoFor = (fy, n = 0) => {
  if (bilder[slug(fy)]) return slug(fy);
  const f = Object.keys(bilder).filter(k => k.startsWith("forside"));
  return f[n % f.length];
};

export function Photo({ id, className = "", eager = false, credit = true }) {
  const b = bilder[id];
  if (!b) return null;
  return (
    <figure className={`foto ${className}`}>
      <img src={b.url} alt={b.alt} width={b.w} height={b.h} loading={eager ? "eager" : "lazy"} fetchpriority={eager ? "high" : undefined} style={{ objectPosition: b.fokus }} />
      {credit && <figcaption><a href={b.page} target="_blank" rel="noreferrer">Foto: {b.credit} · {b.license}</a></figcaption>}
    </figure>
  );
}

export function Level({ c, short = false }) {
  const { level } = c;
  if (c.ex) return <span className="nivaa ukjent">{EX[c.ex]}</span>;
  if (level?.sus) return <span className="nivaa advarsel">Uvanlig lav pris</span>;
  if (!level?.lvl) return <span className="nivaa ukjent">{level?.n ? `Bare ${level.n} lignende` : "Ingen lignende"}</span>;
  return <span className={`nivaa ${level.lvl}`}>{LEVEL[level.lvl]}{!short && <small>{level.lvl === "normal" ? ` ${pct(level.diff)}` : ` ${pctAbs(level.diff)} ${level.diff < 0 ? "under" : "over"}`}</small>}</span>;
}

export const Heart = ({ on }) => <svg viewBox="0 0 24 24" className={`hjerte ${on ? "paa" : ""}`} aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2Z" /></svg>;

export function SaveButton({ id, text = false }) {
  const { saved, toggleSaved } = useApp();
  const on = saved.includes(id);
  return <button type="button" className={text ? "knapp lys" : "lagre"} aria-pressed={on} aria-label={on ? "Fjern fra lagret" : "Lagre bilen"} onClick={e => { e.stopPropagation(); toggleSaved(id); }}><Heart on={on} />{text && (on ? "Lagret" : "Lagre")}</button>;
}

/** Skjuler bilen fra lister og kart. Lagrede biler kan ikke skjules. */
export function HideButton({ c, text = false, after }) {
  const { saved, hidden, hide, unhide } = useApp();
  const ids = [c.id, ...(c.also || [])];
  if (c.status || ids.some(x => saved.includes(x))) return null;
  const off = ids.some(x => hidden.includes(x));
  return <button type="button" className={text ? "knapp lys" : off ? "skjul av" : "skjul"} title={off ? "Vis igjen" : "Skjul"} aria-label={off ? `Vis ${c.name} igjen` : `Skjul ${c.name}`} onClick={() => { if (off) unhide(c); else { hide(c); after?.(); } }}>{text || off ? (off ? "Vis igjen" : "Skjul") : "×"}</button>;
}

/** Prisendring siden bilen ble lagret. */
export function Moved({ c }) {
  const { base } = useApp(), m = priceMove(c, base);
  return m && <p className={`kutt ${m.diff > 0 ? "opp" : ""}`}>{m.text}</p>;
}

export function CarImg({ c }) {
  const src = imgUrl(c);
  return src ? <img src={src} alt={`${c.name} ${c.y}`} loading="lazy" onError={e => { e.currentTarget.style.visibility = "hidden"; }} /> : <span className="uten-bilde">Uten bilde</span>;
}

export const facts = c => [c.y, km(c.km), c.fu !== "A" && FUEL[c.fu], GEAR[c.g]].filter(Boolean).join(" · ");
export const place = c => (!c.loc || c.loc === c.fy ? c.fy : `${c.loc}, ${c.fy}`);

export function CarCard({ c, no, tag }) {
  const { open, base } = useApp();
  const cut = lastCut(c), moved = priceMove(c, base);
  return (
    <li className="kort">
      <div className="kort-bilde"><button type="button" className="flate" tabIndex={-1} aria-hidden="true" onClick={() => open(c.id)}><CarImg c={c} /></button><SaveButton id={c.id} /><HideButton c={c} />{tag && <span className="ny">{tag}</span>}</div>
      <p className="kort-meta">{no != null && <b>{String(no).padStart(2, "0")}</b>}<span>{place(c)}</span><Level c={c} short /></p>
      <h3><button type="button" onClick={() => open(c.id)}>{c.name}</button></h3>
      <p className="kort-fakta">{facts(c)}</p>
      <p className="kort-pris"><strong>{kr(c.p)}</strong>{c.level?.med && !c.level.sus && <span>lignende {kr(c.level.med)}</span>}</p>
      <Moved c={c} />
      {cut && !moved && <p className="kutt">Satt ned {pctAbs(cut.drop, 1)} {date(cut.date)}</p>}
      {c.relist && <p className="kutt varslet">Lagt ut på nytt</p>}
    </li>
  );
}

export function CarRow({ c, no, right }) {
  const { open, byId } = useApp();
  return (
    <li><button type="button" className="rekke" disabled={!byId.has(c.id)} onClick={() => open(c.id)}>
      <span className="rekke-nr">{no}</span><span className="rekke-bilde"><CarImg c={c} /></span>
      <span className="rekke-navn"><b>{c.name}</b><small>{facts(c)} · {c.loc || c.fy}</small></span>
      <span className="rekke-tall">{right || <><b>{kr(c.p)}</b><small><Level c={c} /></small></>}</span>
    </button></li>
  );
}

export function Choice({ label, options, value, onChange, multi = false, all }) {
  const on = v => (multi ? value.includes(v) : value === v);
  const click = v => onChange(multi ? (on(v) ? value.filter(x => x !== v) : [...value, v]) : on(v) && all ? "" : v);
  return (
    <fieldset className="rad"><legend>{label}</legend><div className="valg">
      {all && <button type="button" aria-pressed={multi ? !value.length : !value} onClick={() => onChange(multi ? [] : "")}>{all}</button>}
      {options.map(([v, t]) => <button type="button" key={v} aria-pressed={on(v)} onClick={() => click(v)}>{t}</button>)}
    </div></fieldset>
  );
}

export const Toggle = ({ on, set, children }) => <label className="bryter"><input type="checkbox" checked={on} onChange={e => set(e.target.checked)} /><span>{children}</span></label>;

export function Dialog({ label, className, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    const el = ref.current;
    el.showModal();
    document.body.classList.add("laast");
    return () => { if (!document.querySelector("dialog[open] ~ dialog[open]")) document.body.classList.remove("laast"); el.close(); before?.focus?.(); };
  }, []);
  return <dialog ref={ref} aria-label={label} className={className} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => e.target === ref.current && onClose()}><div className="dialog-inn">{children}</div></dialog>;
}

export const Markdown = ({ text }) => <div className="md" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(marked.parse(text || "")).replace(/<a /g, '<a target="_blank" rel="noreferrer" ') }} />;
export const Ext = ({ c, children = "Se annonsen på Finn" }) => <a className="knapp" href={finnUrl(c)} target="_blank" rel="noreferrer">{children} ↗</a>;
