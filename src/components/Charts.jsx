import { useEffect, useRef, useState } from "react";

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function niceTicks(lo, hi, count = 4, whole = false) {
  if (lo === hi) { const pad = Math.abs(lo) * 0.05 || 1; lo -= pad; hi += pad; }
  const raw = (hi - lo) / count, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw && (!whole || Number.isInteger(s)));
  const out = [];
  for (let t = Math.floor(lo / step) * step; ; t += step) { out.push(Math.round(t * 1e6) / 1e6); if (t >= hi - step * 1e-6) break; }
  return out;
}

/**
 * Linjer eller søyler over tid med trådkors, hull og tabell.
 * labels: x-verdier som tekst. series: [{ id, label, color, values }]. null = ingen data.
 */
export function TimeChart({ title, note, labels, longLabels = labels, series, format, bars = false, zero = false, step = false, height = 230, gapLabel }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState(null);
  const [table, setTable] = useState(false);
  const n = labels.length;
  const shown = series.filter(s => s.values.some(v => v != null));
  const all = shown.flatMap(s => s.values.filter(v => v != null));
  const M = { l: 58, r: 14, t: 10, b: 26 };
  const iw = W - M.l - M.r, ih = height - M.t - M.b;
  let body;
  if (!all.length) body = <p className="tom">Ingen tall for dette utvalget ennå.</p>;
  else {
    const ticks = niceTicks(zero || bars ? 0 : Math.min(...all), Math.max(...all, zero || bars ? 1 : -Infinity), 4, zero || bars);
    const lo = ticks[0], hi = ticks.at(-1);
    const band = iw / n;
    const x = i => (bars ? M.l + band * (i + 0.5) : M.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw));
    const y = v => M.t + ih - ((v - lo) / (hi - lo)) * ih;
    const line = vals => {
      let d = "", on = false;
      vals.forEach((v, i) => {
        if (v == null) { on = false; return; }
        d += on ? (step ? `H${x(i)}V${y(v)}` : `L${x(i)},${y(v)}`) : `M${x(i)},${y(v)}`;
        on = true;
      });
      return d;
    };
    // Hull: dager der ingen serie har tall, mellom første og siste dag med tall
    const has = labels.map((_, i) => shown.some(s => s.values[i] != null));
    const first = has.indexOf(true), last = has.lastIndexOf(true), gaps = [];
    for (let i = first; i <= last; i++) if (!has[i]) { if (gaps.at(-1)?.[1] === i - 1) gaps.at(-1)[1] = i; else gaps.push([i, i]); }
    const k = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 80))));
    const bw = Math.min(24, (band - 4) / shown.length - 2);
    const pick = e => {
      const px = e.clientX - ref.current.getBoundingClientRect().left - M.l;
      setHover(Math.max(0, Math.min(n - 1, bars ? Math.floor(px / band) : Math.round((px / iw) * (n - 1)))));
    };
    const key = e => {
      if (e.key === "ArrowLeft") setHover(h => Math.max(0, (h ?? n) - 1));
      else if (e.key === "ArrowRight") setHover(h => Math.min(n - 1, (h ?? -1) + 1));
      else if (e.key === "Escape") setHover(null);
      else return;
      e.preventDefault();
    };
    const rows = hover == null ? [] : shown.map(s => [s, s.values[hover]]).filter(([, v]) => v != null);
    body = (
      <>
        <svg width={W} height={height} role="img" aria-label={title} tabIndex={0} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)} onKeyDown={key}>
          {ticks.map(t => <g key={t}><line className="grid" x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} /><text className="akse" x={M.l - 8} y={y(t)} textAnchor="end" dominantBaseline="middle">{format(t, true)}</text></g>)}
          {gaps.map(([a, b]) => {
            const x0 = bars ? M.l + band * a : x(Math.max(0, a - 1)), x1 = bars ? M.l + band * (b + 1) : x(Math.min(n - 1, b + 1));
            return <g key={a}><rect className="hull" x={x0} y={M.t} width={x1 - x0} height={ih} />{gapLabel && x1 - x0 > 74 && <text className="akse" x={(x0 + x1) / 2} y={M.t + 14} textAnchor="middle">{gapLabel}</text>}</g>;
          })}
          {labels.map((l, i) => (i % k === 0 && x(i) < W - M.r - 12) && <text key={i} className="akse" x={x(i)} y={height - 7} textAnchor={i === 0 && !bars ? "start" : "middle"}>{l}</text>)}
          {bars
            ? shown.map((s, j) => s.values.map((v, i) => v > 0 && <path key={`${s.id}${i}`} fill={s.color} opacity={hover == null || hover === i ? 1 : 0.55}
                d={(() => { const w = Math.max(2, bw), x0 = x(i) + (j - shown.length / 2) * (w + 2) + 1, h = Math.max(1, y(0) - y(v)), r = Math.min(4, w / 2, h); return `M${x0},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}v${h - r}z`; })()} />))
            : shown.map(s => (
                <g key={s.id}>
                  <path d={line(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                  {s.values.map((v, i) => v != null && s.values[i - 1] == null && s.values[i + 1] == null && <circle key={i} cx={x(i)} cy={y(v)} r="4.5" fill={s.color} />)}
                </g>))}
          {hover != null && !bars && <line className="kors" x1={x(hover)} x2={x(hover)} y1={M.t} y2={M.t + ih} />}
          {!bars && rows.map(([s, v]) => <circle key={s.id} className="punkt" cx={x(hover)} cy={y(v)} r="5" fill={s.color} />)}
        </svg>
        {hover != null && (
          <div className="tips" style={{ left: x(hover), transform: x(hover) > W / 2 ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }}>
            <b>{longLabels[hover]}</b>
            {rows.length ? rows.sort((a, b) => b[1] - a[1]).map(([s, v]) => <span key={s.id}><i style={{ background: s.color }} />{shown.length > 1 && s.label} <strong>{format(v)}</strong></span>) : <span>Ingen data</span>}
          </div>)}
      </>);
  }
  return (
    <figure className="graf">
      <figcaption><h3>{title}</h3>{note && <p>{note}</p>}</figcaption>
      {shown.length > 1 && <ul className="forklaring">{shown.map(s => <li key={s.id}><i style={{ background: s.color }} />{s.label}</li>)}</ul>}
      <div className="graf-flate" ref={ref}>{body}</div>
      {all.length > 0 && <button type="button" className="lenke liten" onClick={() => setTable(t => !t)}>{table ? "Skjul tabell" : "Vis som tabell"}</button>}
      {table && <div className="rulle"><table className="tabell"><thead><tr><th>Dato</th>{shown.map(s => <th key={s.id} className="h">{s.label}</th>)}</tr></thead>
        <tbody>{labels.map((_, i) => i).reverse().map(i => <tr key={i}><td>{longLabels[i]}</td>{shown.map(s => <td key={s.id} className="h">{s.values[i] == null ? "–" : format(s.values[i])}</td>)}</tr>)}</tbody></table></div>}
    </figure>
  );
}

/** Plassering mot de lignende bilene: ett punkt per bil, denne bilen som stor markør. */
export function PriceStrip({ value, peers, med, format }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState(null);
  const vals = [value, med, ...peers.map(p => p.v)];
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.06 || 1;
  const x = v => 12 + ((v - lo + pad) / (hi - lo + 2 * pad)) * (W - 24);
  const anchor = v => (x(v) < 90 ? "start" : x(v) > W - 90 ? "end" : "middle");
  const near = e => {
    const px = e.clientX - ref.current.getBoundingClientRect().left;
    const p = peers.reduce((b, q) => (!b || Math.abs(x(q.v) - px) < Math.abs(x(b.v) - px) ? q : b), null);
    setHover(p && Math.abs(x(p.v) - px) < 18 ? p : null);
  };
  return (
    <div className="graf-flate" ref={ref}>
      <svg width={W} height={104} role="img" aria-label={`${format(value)} mot median ${format(med)}`} onPointerMove={near} onPointerLeave={() => setHover(null)}>
        <line className="grid" x1="0" x2={W} y1="56" y2="56" />
        <line className="ref" x1={x(med)} x2={x(med)} y1="34" y2="78" />
        <text className="akse" x={x(med)} y="96" textAnchor={anchor(med)}>Median {format(med)}</text>
        {peers.map(p => <circle key={p.id} className={`punkt ${p.sold ? "solgt" : ""}`} cx={x(p.v)} cy="56" r={hover?.id === p.id ? 7 : 5} />)}
        <circle className="punkt denne" cx={x(value)} cy="56" r="9" />
        <text className="akse sterk" x={x(value)} y="24" textAnchor={anchor(value)}>Denne {format(value)}</text>
      </svg>
      {hover && <div className="tips" style={{ left: x(hover.v), top: 66, transform: x(hover.v) > W / 2 ? "translateX(-100%)" : "none" }}><b>{hover.label}</b><span>{format(hover.v)}{hover.sold ? ", solgt" : ""}</span></div>}
    </div>
  );
}
