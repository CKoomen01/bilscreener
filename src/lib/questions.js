// Spørsmål til selger. Listen lages alltid av faste regler; Gemini kan lage en grundigere når brukeren ber om det.
import { date, daysBetween, kr, num } from "./format.js";
import { BODY, EX, FUEL, GEAR, SELLER, WD, lastCut } from "./logic.js";
import { daysOut } from "./more.js";

export function baseQuestions(c, det, today) {
  const q = [], age = +today.slice(0, 4) - c.y, ev = c.fu === "E", plug = ev || c.fu?.[0] === "P", has = w => det?.ord?.includes(w), days = daysOut(c, today);
  if (c.level?.sus) q.push("Prisen er uvanlig lav. Hva er grunnen, og er det hele kjøpesummen?");
  if (c.ex === "skade") q.push("Hva er galt med bilen, og har du et kostnadsoverslag fra verksted?");
  if (c.relist) q.push("Hvorfor ble ikke bilen solgt forrige gang den lå ute?");
  else if (days > 60) q.push(`Bilen har ligget ute i ${days} dager. Hva har andre interesserte innvendt?`);
  if (lastCut(c)) q.push("Hvorfor ble prisen satt ned?");
  if (c.sg === "P") q.push("Er det lån eller annet pant i bilen, og hvordan blir det slettet før jeg betaler?");
  if (has("varsellampe")) q.push("Annonsen nevner varsellampe eller feilmelding. Hva er årsaken, og hva koster det å rette?");
  if (has("rust")) q.push("Annonsen nevner rust. Hvor er den, og er noe av det gjennomgående?");
  if (has("oljeforbruk")) q.push("Hvor mye olje bruker bilen mellom hver service?");
  if (!has("service fulgt")) q.push("Er alle servicer tatt til rett tid, og kan jeg se historikken?");
  if (plug && c.km != null) q.push(`Hva er målt batterihelse nå, og gjelder batterigarantien fortsatt etter ${num(c.km)} km?`);
  if (!ev && ["B", "D", "HB"].includes(c.fu) && c.km > 90000 && !has("registerreim byttet")) q.push("Har motoren registerreim eller kjede, og når ble den sist skiftet?");
  if (["D", "PD", "HD"].includes(c.fu) && c.km > 120000) q.push("Er partikkelfilter, EGR-ventil eller injektorer rengjort eller byttet?");
  if (c.g === "A" && !ev && c.km > 100000) q.push("Når ble oljen i automatgiret sist skiftet?");
  if (c.wd === "4" && !ev && c.km > 100000) q.push("Er det gjort noe med firehjulsdriften, og når ble oljen skiftet?");
  if (age >= 4) q.push(det?.eu ? daysBetween(today, det.eu) < 120 ? `Kan bilen EU-godkjennes før salg? Fristen er ${date(det.eu)}`.replace(/\.?$/, ".") : "Hvilke merknader fikk bilen på siste EU-kontroll?" : "Når er neste EU-kontroll, og hvilke merknader fikk bilen sist?");
  q.push("Har bilen hatt skader eller blitt lakkert, og finnes det dokumentasjon?");
  if (!det?.owners) q.push("Hvor mange eiere har bilen hatt, og har den vært utleiebil, leiebil eller drosje?");
  if (!det?.eq?.some(e => /vinterdekk|vinterhjul/i.test(e))) q.push("Følger det med både sommer- og vinterhjul, og hvor mye mønster er igjen?");
  if (c.sg !== "P") q.push(c.w ? `Hva dekker garantien på ${c.w} måneder, og hva er egenandelen?` : "Følger det med garanti, og hva dekker den?");
  q.push("Kan bilen sjekkes på et uavhengig verksted før jeg bestemmer meg?");
  return q;
}

export function questionPrompt(c, det, base, room) {
  const fakta = { bil: c.name, aarsmodell: c.y, km: c.km, drivstoff: FUEL[c.fu], girkasse: GEAR[c.g], hjuldrift: WD[c.wd], karosseri: BODY[c.bo], pris: c.p, selger: SELLER[c.sg], garanti_mnd: c.w, rekkevidde_km: c.r, hestekrefter: det?.hk, eiere: det?.owners, neste_eu_kontroll: det?.eu, omregistrering: det?.omreg && kr(det.omreg), utstyr: det?.eq, ord_i_annonsen: det?.ord, merknad: EX[c.ex], prishistorikk: c.prices, prisnivaa: c.level?.lvl, avvik_prosent: c.level?.diff != null ? Math.round(c.level.diff * 100) : null, lagt_ut: c.pub, lagt_ut_paa_nytt: c.relist, forhandling: room?.why.map(w => w.text) };
  return {
    system: "Du hjelper en norsk bilkjøper med å forberede visning av en bruktbil. Lag 8 til 12 konkrete spørsmål til selger for akkurat denne bilen. Ta med kjente svakheter for modellen, motoren og girkassen bare når du er sikker, og formuler dem som spørsmål. Bruk ellers bare opplysningene du får, og finn aldri på feil eller fakta. Spør ikke om noe som allerede er besvart. Del i «Viktigst», «Teknisk» og «Papirer og pris» med fet skrift og punktlister. Høyst én kort setning om hvorfor etter hvert spørsmål. Bokmål, ingen innledning eller avslutning.",
    messages: [{ role: "user", text: `Fakta: ${JSON.stringify(fakta)}\n\nDisse standardspørsmålene er et utgangspunkt: ${base.join(" ")}` }],
  };
}
