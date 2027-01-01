import { useEffect, useRef } from "react";
import L from "leaflet";
import { useApp } from "../lib/data.js";
import { LEVEL } from "../lib/logic.js";
import { kr, num, plural } from "../lib/format.js";
import { facts } from "./ui.jsx";

const COLOR = { billig: "--billig", normal: "--normal", dyr: "--dyr" };
const el = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; };

export default function MapView({ items }) {
  const { open, theme } = useApp();
  const box = useRef(null), map = useRef(null), layer = useRef(null), fitted = useRef(null);
  useEffect(() => {
    map.current = L.map(box.current, { preferCanvas: true, scrollWheelZoom: false }).setView([59.6, 8.2], 7);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map.current);
    // Rullehjulet blar på siden til du har klikket i kartet
    map.current.on("click popupopen", () => map.current.scrollWheelZoom.enable());
    map.current.on("mouseout", () => map.current.scrollWheelZoom.disable());
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current.remove(); fitted.current = null; };
  }, []);
  useEffect(() => {
    const css = getComputedStyle(document.documentElement), m = map.current;
    // Biler i samme rute på skjermen blir ett punkt. Rutene blir mindre når du zoomer inn.
    const draw = () => {
      layer.current.clearLayers();
      const z = m.getZoom(), cell = z >= 15 ? 1 : 34, groups = new Map();
      for (const c of items) {
        if (c.lat == null || c.lon == null) continue;
        const p = m.project([c.lat, c.lon], z), k = `${Math.floor(p.x / cell)}|${Math.floor(p.y / cell)}`;
        let g = groups.get(k);
        if (!g) groups.set(k, g = { la: 0, lo: 0, cars: [] });
        g.la += c.lat; g.lo += c.lon; g.cars.push(c);
      }
      for (const g of groups.values()) {
        const n = g.cars.length, at = [g.la / n, g.lo / n], lvl = n === 1 ? g.cars[0].level?.lvl : null, cheap = g.cars.filter(c => c.level?.lvl === "billig").length;
        const mk = L.circleMarker(at, { radius: n === 1 ? 7 : Math.min(26, 7 + 2.3 * Math.log2(n)), color: "#fff", weight: 2, fillColor: css.getPropertyValue(n > 1 ? "--s1" : COLOR[lvl] || "--graa-2").trim(), fillOpacity: 0.9 });
        if (n > 9) mk.bindTooltip(num(n), { permanent: true, direction: "center", className: "antall", interactive: false });
        mk.bindPopup(() => {
          const p = el("div", "", "kartboks");
          if (n > 1) p.append(el("b", `${plural(n, "bil", "biler")} her, ${num(cheap)} billige`));
          const order = { billig: 0, normal: 1, dyr: 2 };
          for (const c of [...g.cars].sort((a, b) => (order[a.level?.lvl] ?? 3) - (order[b.level?.lvl] ?? 3) || a.p - b.p).slice(0, n === 1 ? 1 : 6)) {
            const b = el("button", c.name, "lenke");
            b.onclick = () => open(c.id);
            p.append(b, el("span", `${kr(c.p)} · ${facts(c)}${c.level?.lvl ? ` · ${LEVEL[c.level.lvl]}` : ""}`));
          }
          if (n > 6 && z < 15) { const b = el("button", "Zoom inn hit", "lenke"); b.onclick = () => { m.closePopup(); m.setView(at, Math.min(z + 3, 16)); }; p.append(b); }
          return p;
        }, { maxWidth: 340 });
        mk.addTo(layer.current);
      }
    };
    if (fitted.current !== items) {
      fitted.current = items;
      const pts = items.filter(c => c.lat != null && c.lon != null).map(c => [c.lat, c.lon]);
      if (pts.length) m.fitBounds(pts, { padding: [30, 30], maxZoom: 13, animate: false });
    }
    draw();
    m.on("zoomend", draw);
    return () => m.off("zoomend", draw);
  }, [items, theme]);
  const missing = items.filter(c => c.lat == null || c.lon == null).length;
  return (
    <>
      <ul className="forklaring"><li><i className="flere-biler" />Flere biler, trykk for å se de billigste</li><li><i className="billig" />Billig</li><li><i className="normal" />Normal</li><li><i className="dyr" />Dyr</li><li><i />Ikke vurdert</li>{missing > 0 && <li>{num(missing)} uten kartposisjon vises ikke</li>}</ul>
      <div ref={box} className="kart" />
      <p className="fotnote">Klikk i kartet for å zoome med rullehjulet. Biler fra private er plassert omtrentlig, innenfor rundt en kilometer.</p>
    </>
  );
}
