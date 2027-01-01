// Hva som skiller bilen fra de lignende, og som kan forklare prisen. Påvirker aldri prisnivået.
import { median } from "./logic.js";
import { km, num } from "./format.js";

// Samme nøkler som UTSTYR i scripts/vurdering.py
export const EQUIP = { krok: "hengerfeste", skinn: "skinninteriør", acc: "adaptiv cruisekontroll", kamera: "ryggekamera", navi: "navigasjon", bakluke: "elektrisk bakluke", tak: "soltak eller glasstak", hud: "head-up-display", luft: "luftfjæring", varme: "varme i forsetene", keyless: "nøkkelfri tilgang", led: "LED- eller xenonlykter", vinter: "vinterhjul" };
const WORDS = { rust: "rust", varsellampe: "varsellampe eller feilmelding", oljeforbruk: "oljeforbruk", "selges som den er": "at bilen selges som den er" };
const and = l => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} og ${l.at(-1)}`);

/** { kind, sum, rows: [{ p: -1 | 1, text }], missing } eller null når bilen ikke er vurdert */
export function explain(c, det, like) {
  const lv = c.level || {}, kind = lv.sus ? "billig" : lv.lvl;
  if (!kind || c.ex || !like?.length) return null;
  const r = det?.ref || {}, rows = [], missing = [], add = (p, text) => rows.push({ p, text });
  const mk = median(like.map(o => o.km)), dk = c.km / mk - 1;
  if (mk && Math.abs(dk) >= 0.08) add(dk > 0 ? -1 : 1, `Har gått ${km(c.km)}. Halvparten av de lignende har gått ${km(mk)} eller mindre.`);
  const older = like.filter(o => o.y < c.y).length / like.length, newer = like.filter(o => o.y > c.y).length / like.length;
  if (newer - older >= 0.25) add(-1, `${Math.round(newer * 100)} % av de lignende er én årsmodell nyere.`);
  if (older - newer >= 0.25) add(1, `${Math.round(older * 100)} % av de lignende er én årsmodell eldre.`);
  if (det?.hk && r.hk) { const d = det.hk / r.hk[0] - 1; if (Math.abs(d) >= 0.08) add(d < 0 ? -1 : 1, `Motoren har ${num(det.hk)} hk, mot ${num(r.hk[0])} hk i median for de lignende.`); }
  else missing.push("motorstyrke");
  if (c.wd && r.awd) {
    if (c.wd !== "4" && r.awd[0] >= 50) add(-1, `Har ikke firehjulsdrift. Det har ${r.awd[0]} % av de lignende.`);
    if (c.wd === "4" && r.awd[0] <= 50) add(1, `Har firehjulsdrift. Det har bare ${r.awd[0]} % av de lignende.`);
  } else missing.push("hjuldrift");
  if (r.eq) {
    if (r.mis) add(-1, `Annonsen nevner ikke ${and(r.mis.map(k => EQUIP[k]))}, som er vanlig på de lignende.`);
    if (r.ext) add(1, `Har ${and(r.ext.map(k => EQUIP[k]))}, som få av de lignende har.`);
  } else missing.push("utstyr");
  const words = Object.keys(WORDS).filter(w => det?.ord?.includes(w)).map(w => WORDS[w]);
  if (words.length) add(-1, `Annonsen nevner ${and(words)}.`);
  const dealers = like.filter(o => o.sg !== "P").length / like.length;
  if (c.sg === "P" && dealers >= 0.6) add(-1, `Selges privat. ${Math.round(dealers * 100)} % av de lignende selges av forhandler, der garanti oftere er med.`);
  if (c.sg !== "P" && dealers <= 0.4) add(1, "Selges av forhandler, mens de fleste lignende selges privat.");
  const want = kind === "billig" ? -1 : kind === "dyr" ? 1 : 0, hits = rows.filter(x => x.p === want).length;
  rows.sort((a, b) => (b.p === want) - (a.p === want));
  const sum = !want ? (rows.length ? "Prisen er omtrent som de lignende. Dette er forskjellene vi ser." : "Vi ser ingen tydelige forskjeller fra de lignende.")
    : hits ? `${`${["", "Én", "To", "Tre", "Fire", "Fem", "Seks"][hits] || hits} ting`} kan forklare noe av at den er ${kind}.`
    : missing.length === 3 ? "Annonsen gir for få opplysninger til å si hvorfor."
    : kind === "billig" ? "Vi finner ingen forklaring i opplysningene. Det kan være et godt kjøp, eller noe annonsen ikke sier. Spør selgeren." : "Vi finner ingen forklaring i opplysningene. Spør hva som gjør den dyrere, og bruk det når du forhandler.";
  return { kind, sum, rows, missing };
}
