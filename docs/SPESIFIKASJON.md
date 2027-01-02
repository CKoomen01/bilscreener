# Bilscreener – spesifikasjon

Side for å finne bruktbil i Rogaland, Agder, Vestland, Oslo, Akershus, Østfold, Buskerud, Vestfold, Telemark og Innlandet. Bokmål overalt. Ingen score 0–100, ingen daglig KI-tekst, ingen import, ingen biler utenfor de ti fylkene.

## Faste regler
- **Finn:** bare søket (`/mobility/search/api/search/SEARCH_ID_CAR_USED`) og annonsesider (`/mobility/item/<id>`), én innhenting i døgnet, minst 1,2 s mellom kall. Aldri `sort=` eller `/map`. Full stopp ved 403/429, ingen nye forsøk og ingen omvei.
- Fylket avgrenses i søket, ett fylke om gangen. Bilen får fylket den ble funnet i. Alle ti stiller likt.
- Annonsetekst, tittel og modellspesifikasjon lagres og publiseres ikke. Bare fakta, standard utstyrsnavn og treff på faste ord.
- Registreringsnummer og understellsnummer brukes bare i minnet. Skal en bil kjennes igjen senere, lagres et nøklet avtrykk (HMAC med hemmeligheten `BIL_NOKKEL`).
- Private selgere vises uten navn og med posisjon avrundet til ca. 1 km.
- Annonsepris er ikke salgspris. En annonse som forsvinner, er «borte», aldri «solgt».
- Loggene i Actions er offentlige: skriv antall, aldri søk, e-postadresse eller lagrede biler.
- Hull vises som hull. Ukjent er ikke null.
- Loggen slettes aldri.

## Lignende biler
Samme merke, modell, drivstoff og girkasse, årsmodell ±1 og km innenfor ±25 % av bilens egen. Bare biler som ligger ute nå. Kriteriene utvides ALDRI.
- Under 5 lignende: ikke noe merke («for få å sammenligne med»).
- `diff` = pris / median − 1. Billig: `diff <= -0.08`. Dyr: `diff >= 0.08`. Ellers Normal.
- `diff < -0.5`: ikke noe merke, men varsel (`sus`).
- Utenfor sammenligningen (`ex`), både som bil og som grunnlag: `auksjon`, `nybil`, `leasing`, `skade`. Også dubletter, biler uten km, år eller girkasse. Finns leasingannonser hentes ikke.
- `skade` settes ut fra faste ord i annonsen (`skade_ord()`). Er annonsesiden ikke lest (`chk` mangler), vet vi det ikke, og siden sier det.
- Regelen finnes i `scripts/vurdering.py` og `src/lib/logic.js`. `tests/felles_fasit.json` prøves mot begge.

## Kjøreprofil
Regner ut hva bilen koster å bruke. Påvirker aldri merket, sorteringen eller e-posten.

Eierkostnad over tre år = bruk + verdifall + eventuelle renter. Avdrag er ikke en kostnad. Verdifallet er forholdet mellom medianprisen for bilens årsmodell og en som er tre år eldre (ellers to eller fire, regnet om til tre), med minst fem biler av hver. Finnes de ikke, vises ingen eierkostnad.

## Hvorfor er den billig?
`forskjeller()` i `scripts/vurdering.py` regner ut referansen fra de lignende bilene, og `src/lib/forklar.js` lager teksten. Minst fem av de lignende må ha opplysningen. En utstyrsliste med under fem punkter regnes som ukjent. Forklaringen påvirker aldri merket. Nøklene i `UTSTYR` og `EQUIP` skal være like, og en test passer på det.

## Kjøpssjekk og visningsrute
Lagres bare i nettleseren (`bil.sjekk`, `bil.rute`) og deles ikke i felles liste. Ruten har høyst ni biler, og rekkefølgen er regnet i luftlinje.

## Filer i `public/data/`
Datoer er `YYYY-MM-DD` i norsk tid, eller dagnummer (dager siden 2020-01-01) i tabellene.

- `meta.json`: `{updated, lastOk, stale, failed: [fylke], count, gone, read, start, relist, fylker: {navn: antall}}`. `start` = første dag med den nye innhentingen, `relist` = om `BIL_NOKKEL` er satt.
- `cars.json`: `{cols: [...], dict: {mk, md, loc, org}, rows: [[...]]}`, biler som ligger ute. Avsluttende tomme felt er kuttet.
  Felt: `id mk md y km p fu g bo wd fy loc la lo sg org pub img lvl med diff n sus ex chk w r pr rl also miss`
  - `fu`: `B D E HB HD PB PD H2 A`. `g`: `A M`. `bo`: `S V K5 K3 Se F C Ca P Ka A`. `wd`: `4 F R`. `sg`: `P` privat, `M` merkeforhandler, `F` annen forhandler. `fy`: plass i fylkeslisten.
  - `diff` i promille. `pr`: prishistorikk `[[dag, pris], …]`, bare når prisen er endret. `rl`: `[dag ut, dag borte, siste pris]` for forrige annonse. `also`: andre annonser for samme bil. `miss`: ikke funnet i siste innhenting.
- `gone.json`: samme format, annonser som er borte siste 60 dager, pluss `gd` (dag borte) og `days` (dager ute).
- `det/<to siste siffer i id>.json`: `{id: {hk, kg, color, seats, doors, trailer, boot, kwh, eu, reg1, owners, omreg, cls, country, eq: [...], ord: [...], ref}}`. `ref` = `{hk: [median, antall], awd: [prosent med firehjulsdrift, antall], eq: antall med utstyrsliste, mis: [utstyr som mangler], ext: [utstyr få andre har]}`.
- `weeks.json`: ukens utgaver, nyeste først. Lages én gang og endres ikke.
- `trends.json`: `{dates, series: {"<fylke|*>|<drivstoffgruppe|*>": {n, new, gone, cuts}}}`. `null` før `start` og i hull.
- `market.json`: bensin og diesel (SSB 09654), strøm (NO1, NO2, NO5), registrerte personbiler per drivstoff i de ti fylkene (SSB 07849).

## Tilstand i grenen `data` (`state/`)
`log.json.gz` (alle annonser vi har sett i området), `det.json.gz` (fakta fra annonsesidene), `days.json` (vellykkede dager per fylke), `weeks.json`, `power.json`, `mail.json`.

En annonse regnes som borte når den mangler i to vellykkede innhentinger på rad. Datoen er den første av de to.

## Ansvar
- Data: `scripts/finn.py`, `priser.py`, `vurdering.py`, `uke.py`, `fetch_data.py`, `overgang.py`
- E-post og kjøring: `scripts/mail.py`, `.github/workflows/update.yml`
- Felles liste: `deling/` (egen tjeneste og eget lager, kryptert i nettleseren)
- Nettside: `src/`, `index.html`

## Lagrede søk, skjulte biler og endringer

- Et lagret søk husker finnkode og pris for bilene som passet (høyst 2 000), så nye biler og priskutt regnes nøyaktig. Når søket åpnes, regnes alt som sett. Siste nyheter blir liggende til det kommer nye.
- Skjulte biler er borte fra lister og kart, men teller fortsatt som lignende biler og i modelltallene.
- Rekkevidde gjelder bare elbiler. Tall under 50 eller over 1 000 km regnes som ukjent.
- Alt dette ligger bare i nettleseren (`src/lib/folg.js`).
- Tekstregel: overskrifter er korte navn, ikke spørsmål. Ingen ingress som forklarer siden.
