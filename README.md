# Bilscreener Sør-Norge

Oversikt over bruktbiler til salgs på Finn i Rogaland, Agder, Vestland, Oslo, Akershus, Østfold, Buskerud, Vestfold, Telemark og Innlandet: https://ckoomen01.github.io/bilscreener/

- Alle fylkene stiller likt, og ingenting er filtrert fra start.
- Hver bil merkes Billig, Normal eller Dyr mot lignende biler som ligger ute nå: samme merke, modell, drivstoff og girkasse, høyst én årsmodell unna og innenfor ±25 % på kilometer. Grensene er 8 % under og over medianen. Med færre enn fem lignende settes ikke noe merke, og kriteriene utvides aldri.
- Nye biler, auksjon, leasing og biler med skade vises, men holdes utenfor sammenligningen.
- En pris mer enn halvparten under lignende biler gir et varsel om feil eller svindel, ikke merket Billig.
- Kjøreprofilen viser hva en bil koster å bruke og å eie i tre år. Den påvirker ikke prisnivået.
- «Forskjeller fra lignende» viser hva som skiller bilen fra de lignende: motor, hjuldrift, km, årsmodell, utstyr og selger.
- Søk kan lagres. Forsiden viser hva som er nytt og satt ned i pris siden sist.
- Lagrede biler viser prisendringen siden de ble lagret. Biler kan skjules fra lister og kart, men teller fortsatt som lignende biler.
- Lagrede biler får en kjøpssjekk og kan settes sammen til en visningsrute i Google Maps.

## Datakilder

| Kilde | Brukes til |
|---|---|
| Finn.no | Annonser til salgs |
| SSB | Pumpepriser og bilbestand |
| hvakosterstrommen.no | Strømpriser |
| OpenStreetMap | Kart |
| Wikimedia Commons | Bilder av fylkene, kreditert på siden |

### Begrensninger

- Prisene er **annonsepriser, ikke salgspriser**.
- En annonse som forsvinner, er ikke nødvendigvis en solgt bil. Den regnes som borte når den mangler i to fulle innhentinger.
- Utstyr, motor og tilstand er ikke med i sammenligningen.
- Annonsesidene leses litt etter litt. Biler som ikke er lest, mangler blant annet hjuldrift og karosseri.
- Dager uten fullstendig innhenting vises som hull.

### Finns regler

Finns `robots.txt` tillater ikke systematisk automatisert bruk uten samtykke. Eieren kjører innhentingen på egen risiko: én gang i døgnet, minst 1,2 sekunder mellom hver forespørsel, og bare søket og annonsesidene. All henting stopper hvis Finn svarer med sperre (403 eller 429). Titler og annonsetekster lagres og publiseres ikke. Registrerings- og understellsnummer brukes bare til å kjenne igjen biler, og lagres bare som nøklede avtrykk.

## Den daglige kjøringen

`.github/workflows/update.yml` starter kl. 02.10 UTC (03.10 norsk vintertid). GitHub kan starte den noe senere, og den tar en til to timer.

1. Loggen hentes fra grenen `data`. Kan den ikke leses, stopper kjøringen før innhenting.
2. `scripts/fetch_data.py` henter alle bilene, leser inntil 1800 nye annonsesider og regner ut datasettet.
3. Loggen lagres i grenen `data`, men aldri hvis den har færre biler enn før.
4. `scripts/mail.py` sender e-post.
5. Testene kjøres, og siden bygges og publiseres.

Et nytt forsøk starter kl. 07.50 UTC. Det gjør ingenting når alle fylkene er hentet den dagen. Ved push til `main` publiseres ny kode med lagrede data, uten innhenting fra Finn.

Kjør manuelt: **Actions > Hent bildata og publiser > Run workflow**.

## Hemmeligheter

Legges inn under **Settings > Secrets and variables > Actions > New repository secret**. Mangler de, kjører resten som vanlig.

| Navn | Verdi |
|---|---|
| `BIL_NOKKEL` | En lang, tilfeldig tekst du lager selv. Gjør at biler som er lagt ut på nytt, blir kjent igjen. Skal ikke endres siden |
| `GMAIL_USER` | Gmail-adressen som sender |
| `GMAIL_APP_PASSWORD` | App-passordet for kontoen |
| `ALERT_TO` | Adressen som skal få e-posten |
| `SOK` | Søket ditt. Velg filtre under «Biler» og kopier koden derfra |
| `LAGREDE` | Valgfritt. Kopier listen fra «Lagret» for å få beskjed om ny pris eller borte annonse |

E-post er ikke i bruk: hemmelighetene for det er ikke lagt inn, og valgene for å kopiere `SOK` og `LAGREDE` er fjernet fra siden. Koden ligger klar i `scripts/mail.py`. Settes det opp igjen, gjelder dette: e-posten kommer høyst én gang om dagen, med høyst 15 biler: nye treff og priskutt i søket, endringer i lagrede biler, og beskjed når innhentingen feiler og når den virker igjen. Første kjøring med `SOK` er bare et utgangspunkt. Søk og biler skrives aldri til loggen.

Test oppsettet med **Run workflow** og kryss for test-e-post.

## Kjøre lokalt

```bash
npm install
pip install -r scripts/requirements.txt

python scripts/fetch_data.py --out public/data --cache cache/state --offline   # regn på nytt uten å hente noe
python scripts/fetch_data.py --out public/data --cache cache/state --fylker Oslo --max-items 20   # liten innhenting
npm run dev

python scripts/mail.py --dry-run epost.html   # forhåndsvis e-posten uten å sende

python -m unittest discover -s tests -p "test_*.py"
npm test
```

## Mapper

| Mappe | Innhold |
|---|---|
| `scripts/` | Innhenting, beregning og e-post (Python) |
| `src/` | Nettsiden (React og Vite) |
| `public/data/` | Datafilene siden leser. Lages av `fetch_data.py` og ligger ikke i `main` |
| `cache/` | Lokal kopi av grenen `data` |
| `deling/` | Lagring for felles liste (Cloudflare Worker med KV) |
| `tests/` | Tester. `felles_fasit.json` prøves mot både Python og JavaScript |
| `docs/` | Spesifikasjon |

`scripts/overgang.py` ble brukt én gang for å ta med prishistorikken fra 2026.

## Felles liste

Innholdet krypteres i nettleseren, og nøkkelen finnes bare i invitasjonslenken. Tjenesten er satt opp, og adressen står i `src/config.js`. Slik settes den opp på nytt:

1. `npx wrangler kv namespace create bilscreener-liste` i `deling/`, og lim inn id-en i `wrangler.toml`.
2. `npx wrangler deploy`.
3. Sett adressen i `src/config.js`.
