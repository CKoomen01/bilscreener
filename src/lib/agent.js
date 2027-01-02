// Verktøyene assistenten kan bruke: søke, åpne, sammenligne, filtrere siden, hente markedstall og søke på nettet.
import { BODY, EX, FUEL, FUELS, FYLKER, GEAR, LEVEL, PLACES, SELLER, WD, applyFilters, finnUrl, lastCut, median, peers } from "./logic.js";
import { NO_FILTER, costsStore, profileStore } from "./store.js";
import { loadDet } from "./data.js";
import { runningCost } from "./kost.js";
import { bargaining, daysOut } from "./more.js";
import { today } from "./format.js";
import { generate } from "./gemini.js";

const S = (type, description, extra = {}) => ({ type, description, ...extra });
const list = (description, values) => S("array", description, { items: { type: "string", ...(values ? { enum: values } : {}) } });
const FILTER = {
  fylker: list("Tom = alle", FYLKER),
  merker: list("Merke, f.eks. «Volkswagen»"),
  modeller: list("Modell eller del av navn, f.eks. «Golf»"),
  drivstoff: list("el, bensin, diesel, hybrid (uten lading), ladbar (ladbar hybrid)", Object.keys(FUELS)),
  karosseri: list(Object.entries(BODY).map(([k, v]) => `${k} = ${v}`).join(", "), Object.keys(BODY)),
  girkasse: S("string", "A = automat, M = manuell", { enum: ["A", "M"] }),
  firehjulsdrift: S("boolean", "Bare biler med firehjulsdrift"),
  selger: S("string", "P = privat, F = forhandler", { enum: ["P", "F"] }),
  min_pris: S("number", "Kr"), maks_pris: S("number", "Kr"), min_aar: S("number", "Eldste årsmodell"), maks_aar: S("number", "Nyeste årsmodell"), maks_km: S("number", "Maks kilometer"), min_rekkevidde: S("number", "Minste rekkevidde i km. Bare elbiler."),
  avstand_fra: S("string", "Sted å måle fra", { enum: Object.keys(PLACES) }), maks_avstand_km: S("number", "Luftlinje. Krever avstand_fra."),
  prisnivaa: S("string", "Mot lignende biler", { enum: Object.keys(LEVEL) }),
  kun_nye: S("boolean", "Lagt ut siste sju dager"), kun_prisnedsatt: S("boolean", "Satt ned i pris"),
  sorter: S("string", "billigst = mest under lignende biler", { enum: ["nyest", "billigst", "pris", "km", "aar", "kutt", "lengst", "naermest"] }),
};
const obj = (properties, required) => ({ type: "object", properties, ...(required ? { required } : {}) });
const KODE = { finnkode: S("string", "Finn-koden") };

export const DECLARATIONS = [
  { name: "sok_biler", description: "Søker i bilene til salgs uten å endre siden. Gir også medianpris for treffene.", parameters: obj({ ...FILTER, antall: S("number", "Standard 8, maks 25") }) },
  { name: "vis_pa_siden", description: "Setter filtrene på siden. Bruk når brukeren ber deg vise, finne eller filtrere.", parameters: obj(FILTER) },
  { name: "sok_borte", description: "Annonser som forsvant siste 60 dager: dager ute og siste pris. Ikke nødvendigvis solgt.", parameters: obj({ fylker: FILTER.fylker, merker: FILTER.merker, modeller: FILTER.modeller, drivstoff: FILTER.drivstoff, antall: S("number", "Standard 10, maks 25") }) },
  { name: "hent_bil", description: "Alle fakta, utstyr, prishistorikk, lignende biler, forhandlingsrom og brukskostnad for én bil.", parameters: obj(KODE, ["finnkode"]) },
  { name: "apne_bil", description: "Åpner bilen på siden.", parameters: obj(KODE, ["finnkode"]) },
  { name: "lagre_bil", description: "Lagrer en bil, eller fjerner den fra lagret.", parameters: obj({ ...KODE, lagre: S("boolean", "false = fjern") }, ["finnkode"]) },
  { name: "modellpriser", description: "Medianpris og antall per årsmodell for en modell, pluss drivstoffpriser.", parameters: obj({ merke: S("string", "Merke"), modell: S("string", "Modell"), drivstoff: FILTER.drivstoff }, ["merke", "modell"]) },
  { name: "nettsok", description: "Søker på nettet: kjente feil, tester, tilbakekallinger, avgifter.", parameters: obj({ sporsmal: S("string", "Spørsmålet") }, ["sporsmal"]) },
];
export const STEP_LABEL = { sok_biler: "Søker i bilene", vis_pa_siden: "Setter filtrene", sok_borte: "Søker i borte annonser", hent_bil: "Henter bilen", apne_bil: "Åpner bilen", lagre_bil: "Oppdaterer lagret", modellpriser: "Henter priser", nettsok: "Søker på nettet" };

const low = s => String(s).toLowerCase();
/** Gjør assistentens valg om til filtre. Merke og modell matches mot navnene som finnes i dataene. */
export function toFilter(a, cars) {
  const f = { ...NO_FILTER };
  const mk = (a.merker || []).map(low), md = (a.modeller || []).map(low);
  if (mk.length) { f.mk = [...new Set(cars.filter(c => mk.some(m => low(c.mk) === m || low(c.mk).startsWith(m))).map(c => c.mk))]; if (!f.mk.length) f.q = a.merker[0]; }
  if (md.length) {
    f.md = [...new Set(cars.filter(c => c.md && (!f.mk.length || f.mk.includes(c.mk)) && md.some(m => ` ${low(c.md)} `.includes(` ${m} `) || low(c.name) === m)).map(c => `${c.mk}|${c.md}`))];
    if (!f.md.length) f.q = a.modeller[0];
    else if (!f.mk.length) f.mk = [...new Set(f.md.map(k => k.split("|")[0]))];
  }
  const ok = (v, all) => (v || []).filter(x => all.includes(x));
  f.fy = ok(a.fylker, FYLKER); f.fu = ok(a.drivstoff, Object.keys(FUELS)); f.bo = ok(a.karosseri, Object.keys(BODY));
  for (const [from, to] of [["girkasse", "g"], ["selger", "sg"], ["min_pris", "minP"], ["maks_pris", "maxP"], ["min_aar", "minY"], ["maks_aar", "maxY"], ["maks_km", "maxKm"], ["min_rekkevidde", "minR"], ["avstand_fra", "from"], ["maks_avstand_km", "maxDist"], ["prisnivaa", "level"], ["sorter", "sort"]]) if (a[from]) f[to] = a[from];
  f.awd = !!a.firehjulsdrift; f.onlyNew = !!a.kun_nye; f.onlyCut = !!a.kun_prisnedsatt;
  return f;
}

function brief(c) {
  const k = lastCut(c);
  return {
    finnkode: c.id, bil: c.name, aarsmodell: c.y, km: c.km, drivstoff: FUEL[c.fu], girkasse: GEAR[c.g], hjuldrift: WD[c.wd] || "ikke oppgitt", karosseri: BODY[c.bo], pris: c.p, sted: `${c.loc || ""} (${c.fy})`, selger: SELLER[c.sg], lenke: finnUrl(c), lagt_ut: c.pub,
    ...(c.status ? { borte: c.gone, dager_ute: c.days } : { prisnivaa: c.ex ? `${EX[c.ex]}, ikke sammenlignet` : c.level?.sus ? "uvanlig lav, mulig feil eller svindel" : c.level?.lvl || "for få å sammenligne med", avvik_prosent: c.level?.lvl ? Math.round(c.level.diff * 100) : null, lignende: c.level?.n || 0 }),
    ...(k ? { satt_ned_prosent: Math.round(k.drop * 1000) / 10 } : {}),
  };
}

export const createExecutor = getCtx => async (name, a) => {
  const x = getCtx(), missing = { feil: "Bilen finnes ikke i datasettet." };
  const byId = id => x.byId.get(String(id).replace(/\D/g, ""));
  switch (name) {
    case "sok_biler": { const r = applyFilters(x.cars, toFilter(a, x.cars), today()); return { treff: r.length, medianpris: median(r.map(c => c.p)), biler: r.slice(0, Math.min(25, a.antall || 8)).map(brief) }; }
    case "vis_pa_siden": { const f = toFilter(a, x.cars), r = applyFilters(x.cars, f, today()); x.setFilters(f); x.go("biler"); return { viser: r.length, forste: r.slice(0, 3).map(brief) }; }
    case "sok_borte": { const r = applyFilters(x.gone || [], toFilter(a, x.gone || []), today()).sort((p, q) => (p.gone < q.gone ? 1 : -1)); return { treff: r.length, median_dager_ute: median(r.map(c => c.days)), annonser: r.slice(0, Math.min(25, a.antall || 10)).map(brief) }; }
    case "hent_bil": {
      const c = byId(a.finnkode);
      if (!c) return missing;
      const det = await loadDet(c.id), p = peers(c, x.cars), cost = runningCost(c, det, profileStore.get(), costsStore.get(), x.market, +today().slice(0, 4)), b = bargaining(c, det, x.cars, x.gone, today());
      return { ...brief(c), ...(det || { merknad: "Annonsesiden er ikke lest ennå" }), rekkevidde_km: c.r, garanti_mnd: c.w, dager_ute: daysOut(c, today()), prishistorikk: c.prices, lagt_ut_paa_nytt: c.relist, median_lignende: c.level?.med, lignende_biler: p.sort((m, n) => m.p - n.p).slice(0, 10).map(brief), forhandling: b?.why.map(w => w.text), brukskostnad_per_aar: cost && Object.fromEntries([...cost.rows, ["Sum", cost.total]]), notat: x.notes[c.id] };
    }
    case "apne_bil": { const c = byId(a.finnkode); if (!c) return missing; x.open(c.id); return { ok: true }; }
    case "lagre_bil": { const c = byId(a.finnkode); if (!c) return missing; if (x.saved.includes(c.id) !== (a.lagre !== false)) x.toggleSaved(c.id); return { ok: true }; }
    case "modellpriser": {
      const r = applyFilters(x.cars, toFilter({ merker: [a.merke], modeller: [a.modell], drivstoff: a.drivstoff }, x.cars), today()).filter(c => !c.ex && !c.level?.sus), y = {};
      for (const c of r) (y[c.y] ||= []).push(c);
      return { modeller: [...new Set(r.map(c => c.name))], per_aarsmodell: Object.fromEntries(Object.entries(y).map(([k, v]) => [k, { antall: v.length, medianpris: v.length >= 5 ? median(v.map(c => c.p)) : "for få", median_km: median(v.map(c => c.km)) }])), drivstoffpris: { bensin: x.market?.fuel?.bensin?.at(-1), diesel: x.market?.fuel?.diesel?.at(-1) } };
    }
    case "nettsok": { const r = await generate({ system: "Du hjelper en norsk bruktbilkjøper. Svar kort på bokmål med årsmodeller, tall og forbehold.", messages: [{ role: "user", text: a.sporsmal }], search: true }); return { svar: r.text, kilder: r.sources.slice(0, 5) }; }
    default: return { feil: `Ukjent verktøy ${name}` };
  }
};

export const systemPrompt = x => `Du er assistenten på Bilscreener Sør-Norge, en side med bruktbiler til salgs på Finn i ${FYLKER.join(", ")}. Alle fylkene stiller likt. Brukeren skal kjøpe, ikke lease.

Svar på norsk bokmål, kort og konkret. Bruk verktøyene i stedet for å gjette. Når brukeren ber deg finne eller vise biler, bruk vis_pa_siden og nevn de beste treffene. Lenk biler slik: [bil](lenke).

Prisnivået sammenligner annonseprisen med biler som ligger ute nå: samme merke, modell, drivstoff og girkasse, høyst én årsmodell unna og innenfor 25 % på kilometer. Billig er minst 8 % under medianen, dyr minst 8 % over, og det kreves minst fem lignende. Utstyr, motor og tilstand er ikke med. Si aldri at en annonsepris er en salgspris, eller at en borte annonse er solgt. Er prisen mer enn halvparten under, advar om feil eller svindel. Mangler en opplysning, si at den er ukjent. Minn om skader, pant og verkstedsjekk når brukeren vurderer en konkret bil.

Sist oppdatert ${x.meta?.updated}. ${x.cars.length} biler til salgs. I dag er det ${today()}.`;
