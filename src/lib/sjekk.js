// Kjøpssjekken: faste punkter tilpasset bilen. Det du krysser av, lagres bare i nettleseren.
import { dateY, daysBetween, num } from "./format.js";

export const LINKS = { heftelser: "https://rettsstiftelser.brreg.no/", kjoretoy: "https://www.vegvesen.no/kjoretoy/kjop-og-salg/kjoretoyopplysninger/sjekk-kjoretoyopplysninger/", kontrakt: "https://www.forbrukerradet.no/forside/kontrakter/", salgsmelding: "https://www.vegvesen.no/kjoretoy/kjop-og-salg/salgsmelding-og-omregistrering/" };

/** [{ title, items: [{ id, text, link?, linkText? }] }] */
export function checklist(c, det, today) {
  const ev = c.fu === "E", plug = ev || c.fu?.[0] === "P", age = +today.slice(0, 4) - c.y, left = det?.eu ? daysBetween(today, det.eu) : null;
  const g = [
    { title: "Før du drar", items: [
      { id: "heftelser", text: "Søk etter lån og pant i bilen med registreringsnummeret. Gjelden følger bilen, ikke selgeren.", link: LINKS.heftelser, linkText: "Brønnøysundregistrene" },
      { id: "kjoretoy", text: "Sjekk at årsmodell, førstegangsregistrering og EU-kontroll stemmer med annonsen.", link: LINKS.kjoretoy, linkText: "Statens vegvesen" },
      left != null && { id: "eu", text: left < 0 ? `Fristen for EU-kontroll gikk ut ${dateY(det.eu)}. Be om godkjent kontroll før du kjøper.` : `Neste EU-kontroll er innen ${dateY(det.eu)}. Spør om den kan tas før salget.` },
      { id: "service", text: "Be om bilder av servicehefte og kvitteringer." },
      c.sg === "P" && { id: "eier", text: "Sjekk at selgeren er den registrerte eieren. Be om å få se legitimasjon når dere møtes." },
    ] },
    { title: "På visning", items: [
      { id: "understell", text: "Se at understellsnummeret på bilen er det samme som i vognkortet." },
      { id: "karosseri", text: "Gå rundt bilen i dagslys. Se etter rust, ulik lakk og skjeve åpninger mellom panelene." },
      { id: "dekk", text: "Mål mønsterdybden på begge hjulsett, og se om dekkene er ujevnt slitt." },
      { id: "kaldstart", text: ev ? "Start bilen og se at ingen varsellamper blir stående på." : "Start motoren kald. Lytt etter ulyder, og se etter røyk og varsellamper." },
      plug && { id: "lading", text: "Prøv å lade bilen, og sjekk at ladekabelen følger med." },
    ] },
    { title: "Prøvekjøring", items: [
      { id: "kjoring", text: "Kjør både i by og på landevei, minst 20 minutter." },
      { id: "bremser", text: "Brems hardt på et trygt sted. Bilen skal ikke trekke til siden eller riste." },
      c.g === "A" && !ev && { id: "automat", text: "Kjenn at automatgiret skifter uten rykk, også når bilen er varm." },
      c.g === "M" && { id: "clutch", text: "Kjenn etter om clutchen slurer i høyt gir, og om girene går lett inn." },
      c.wd === "4" && { id: "firehjul", text: "Sving rundt med fullt rattutslag i lav fart. Hugging kan tyde på feil i firehjulsdriften." },
    ] },
    { title: "Før du betaler", items: [
      { id: "verksted", text: "Få bilen sjekket på et uavhengig verksted, og be om rapporten skriftlig." },
      plug && { id: "batteri", text: `Få målt batterihelsen, og les hva batterigarantien dekker${c.km != null ? ` etter ${num(c.km)} km` : ""}.` },
      !ev && c.km > 90000 && { id: "reim", text: "Finn ut om motoren har registerreim, og når den sist ble skiftet." },
      c.fu === "D" && { id: "dpf", text: "Spør verkstedet om tilstanden til partikkelfilter og EGR-ventil." },
      age >= 10 && { id: "rust", text: "Be verkstedet se spesielt etter rust under bilen." },
      { id: "kontrakt", text: "Skriv kontrakt, og før opp alle kjente feil og alt selgeren har lovet.", link: LINKS.kontrakt, linkText: "Forbrukerrådet" },
      { id: "betaling", text: "Betal først når pant er slettet, kontrakten er signert og salgsmeldingen er sendt.", link: LINKS.salgsmelding, linkText: "Statens vegvesen" },
    ] },
  ];
  return g.map(x => ({ ...x, items: x.items.filter(Boolean) }));
}
export const progress = (groups, done = []) => { const all = groups.flatMap(g => g.items); return { done: all.filter(i => done.includes(i.id)).length, all: all.length }; };
