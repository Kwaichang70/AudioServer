# Changelog

A running log of the multi-sprint rework that took AudioServer from "runs on
my desk" to production-ready on the Synology. Sorted newest first. Tags are
the kind of change, not semver — there are no releases yet.

## Verbeterplan december (24 december)

- **Zoeken zonder bron doet niets meer stiekem.** Zet je alle bronnen uit, dan
  vraagt de app er één te kiezen en gaat er geen verzoek uit. De server weigert
  een lege of onbekende bronnenlijst met een `400` (`invalid_sources`).
- **Resultaten horen bij de zoekopdracht die ze opleverde.** Wijzig je daarna
  een filter, dan staat dat erbij, met een knop "Apply filters". "Niets
  gevonden", "een deel van de bronnen faalde" en "alles faalde" zijn nu drie
  verschillende meldingen, de laatste twee met een knop om het opnieuw te
  proberen.
- **Een storing bij Qobuz of Spotify is nu zichtbaar.** Beide slikten hun
  fouten in, waardoor een storing eruitzag als "0 resultaten".
- **Het kwaliteitsfilter werkt vóór het samenvoegen.** Eerst kon een hi-res
  versie verdwijnen achter een mp3 van een andere bron, afhankelijk van welke
  bron het eerst antwoordde. Bekende grens: het filter ziet per bron alleen de
  eerste 20 resultaten.
- **Een andere bron kiezen speelt ook echt die bron,** met het eigen nummer en
  formaat. Kan een bron niet spelen, dan staat dat erbij (Tidal: alleen
  bekijken) en blijft de wachtrij zoals hij was.
- **Lange lijsten laden door tot het einde.** Albums, artiesten en tracks
  konden al na de eerste 60 blijven staan tot je op "Load More" drukte.
- **Geen "Too many requests" meer bij gewoon gebruik.** De grens was 100
  verzoeken per minuut per adres. Nu lange lijsten zelf doorladen, haal je die
  met scrollen, en apparaten achter hetzelfde adres deelden hem. Een ingelogd
  apparaat heeft nu een eigen grens van 600 per minuut. Zonder geldige login en
  voor API-sleutels blijft het 100, en de grens op inlogpogingen is gelijk
  gebleven. Wie de grens raakt, staat één keer per minuut in het logboek.
- **De app herstelt zelf na een lange storing.** Hij gaf het na een aantal
  pogingen op; nu blijft hij het proberen (hooguit 10 seconden tussen twee
  pogingen), laat hij een balk zien met "Reconnect now", en stuurt hij na
  herstel geen oude opdrachten alsnog. Bij uitloggen of een ingetrokken sessie
  stopt hij.
- **Meldingen zijn leesbaar in het lichte thema.** Waarschuwingen stonden in
  lichtgeel op lichtgrijs. En op een telefoon staat de artiest in de
  zoekresultaten onder de titel; eerst bleef van de titel één letter over.
- **Vaste Node-versie:** `.nvmrc` (24) en `engines` (22 tot en met 24).
- **Zoekantwoord op één plek vastgelegd:** `shared/fixtures/search-response.json`
  wordt aan de serverkant, in de app en tegen OpenAPI getest.
- **Gecontroleerd:** server (103 bestanden, 818 tests) en app (71 bestanden, 372
  tests) groen op Node 22 en Node 24, typecheck, lint, opmaak en build ook. In de draaiende app: lijsten tot het einde
  (130 artiesten, 130 albums, 260 tracks), zoeken, filteren en afspelen, en een
  storing van 100 seconden met de pagina open: 0,7 seconde nadat de server
  klaar was, was de verbinding terug zonder verversen. De herstelproef op een
  lege installatie slaagde (`docs/backup-restore.md`); metingen staan in
  `docs/performance.md`.
- **Niet gedaan, want dat kan alleen bij jou thuis:** alles met de NAS, de
  speakers, een echte telefoon en gekoppelde diensten. Het invulformulier staat
  in `docs/praktijktest-2026-12.md`. De keuzes over omzetten voor speakers,
  `MCP_ACCESS` en de container zonder root wachten daarop; de standaarden zijn
  niet veranderd.

## MCP via Tailscale (24 november)

- **Grokbot en Jarvis kunnen AudioServer via Tailscale bedienen.** Er hoeft
  niets extra te draaien: de MCP-server luistert al op het Tailscale-adres
  van de NAS (`http://diskstation.<tailnet>:3001/mcp`).
- **Nieuw: `MCP_ACCESS`.** Met `MCP_ACCESS=tailscale` beantwoordt `/mcp`
  alleen nog apparaten in je tailnet. Via het publieke adres krijg je dan een
  `403`, ook met een geldige sleutel, dus de MCP-server hoeft niet meer op het
  open internet te staan. `private` laat ook het thuisnetwerk toe; `any`
  (standaard) verandert niets. De connector op grok.com werkt alleen met
  `any`.
- Stappen, adressen en een voorbeeldconfiguratie: `docs/mcp.md`, "Via
  Tailscale".
- **Gecontroleerd:** 25 nieuwe tests (adresbereiken, de drie standen, een
  vervalste doorstuurheader). Niet getest tegen de NAS zelf: die stond uit.

## Fase 12: bouwen, testen en opruimen (T01–T10)

- **De server start sneller en lichter op de NAS.** De image draait nu
  gecompileerde code in plaats van de TypeScript-bron bij elke start te
  vertalen. Bron, tests en de vertaler zitten niet meer in de image.
  De opdrachten uit het runbook blijven precies hetzelfde:
  `npm run db:backup`, `db:verify`, `db:restore` en `user:password` werken in
  de container en op een ontwikkelmachine.
- **Eén soort regeleinde in de hele repo** (`.gitattributes`). Op Windows
  faalde de opmaakcontrole op 331 bestanden en herschreef elke commit de
  regeleinden. De controle slaagt nu overal en draait mee in de CI.
- **Strengere controles:** de lintregels die als waarschuwing liepen "tot de
  achterstand weg was" zijn nu fouten (de achterstand was al nul), en twee
  extra TypeScript-controles staan aan.
- **Dekking van de tests is voor het eerst gemeten:** server 73% van de
  regels, app 66%. `npm run test:coverage` herhaalt de meting.
- **Tests op een pc met weinig geheugen:** lokaal draaien er twee
  testprocessen tegelijk (vast in de configuratie); de CI houdt de standaard.
- **De CI controleert ook de onderhoudsscripts** in de gebouwde image, en dat
  er geen bron of vertaler in zit.
- **Opgeruimd:** zes afgesloten plannen staan in `docs/history/`; de README
  wijst naar het huidige plan. Een ongebruikte `Dockerfile.librespot` is weg.
- **Gecontroleerd:** lint, opmaak, typecheck, server (101 bestanden, 775
  tests), app (69 bestanden, 347 tests) en build groen. De image is lokaal
  gebouwd en gestart: gereed, app geserveerd, back-up en verify gedraaid,
  healthcheck gezond, netjes afgesloten.
- **Niet gedaan, met reden:**
  - **De container draait nog als root.** Als gewone gebruiker kan hij op een
    Synology mogelijk je muziekmap niet lezen (de rechten daar hangen aan
    DSM-gebruikers), en de bestaande datamap is van root. Dat is alleen op de
    NAS te testen.
  - **Eén bron voor API-typen** (server, OpenAPI en app hebben elk hun eigen
    beschrijving): een grote verbouwing, apart te plannen.
  - **Grote versie-upgrades** (Express 5, Tailwind 4, Vite 8) en het
    opschonen van de `overrides`: geen aanleiding, wel risico.
  - **De strengste TypeScript-controle** (`noUncheckedIndexedAccess`): 260
    meldingen.
  - **Librespot als kant-en-klaar bestand** in plaats van uit bron bouwen: er
    is geen officiële bron voor zo'n bestand die ik kan vertrouwen.

## Fase 11: de app (C01–C09)

- **Na een kamerwissel zie je de wachtrij van die kamer.** De app hield één
  volgnummer bij voor alle kamers. Stapte je over naar een kamer met een lager
  volgnummer, dan werd de wachtrij van die kamer weggegooid en bleef je naar
  de vorige kamer kijken. Het volgnummer telt nu per kamer, en nieuws van een
  andere kamer wordt genegeerd.
- **Minder onnodig hertekenen:** een bericht van de server dat niets aan de
  wachtrij verandert, laat de wachtrij met rust. Eerst tekende elk bericht
  alle onderdelen die de speler lezen opnieuw.
- **Een pagina die vastloopt, neemt het menu en de speler niet meer mee.** Je
  ziet de melding op de plek van de pagina; een andere pagina kiezen werkt
  gewoon.
- **Beter leesbare grijze tekst**, in het donkere en het lichte thema: de
  secundaire tekst haalt nu overal de norm voor contrast (4,5:1). Eerst was
  dat 3,5:1 en voor de lichtste tekst 2,3:1.
- **Inzoomen met twee vingers** werkt weer op Android; de pagina blokkeerde
  dat.
- **iPhone en iPad:** het icoon op het beginscherm is nu het echte icoon
  (PNG) in plaats van een schermafbeelding.
- **Vergrendelscherm:** je ziet waar het nummer is en kunt erin spoelen.
- **Radio:** de laatste Nederlandse teksten in de Engelse app zijn vertaald
  ("Featured NL", "Search", "Find", "Loading…").
- **Opgeruimd:** ongebruikte code, en een socketstatus die bij elke
  statuswijziging alles liet hertekenen zonder dat iets hem las.
- **Gecontroleerd:** lint, typecheck, client (69 bestanden, 347 tests, 5
  nieuw) en de productie-build groen. De server is in deze fase niet
  gewijzigd. De pagina's zelf zijn niet in de browser bekeken: zonder server
  komt de app lokaal niet voorbij het laadscherm.
- **Niet gedaan:**
  - Witte tekst op de roze knoppen haalt 3,8:1 in plaats van 4,5:1. Donkerder
    roze maakt roze tekst op de donkere achtergrond juist slechter leesbaar;
    dat is een ontwerpkeuze die je zelf moet zien.
  - Kleinere wachtrijberichten en de server die zelf het stream-adres voor
    een speaker bouwt (doorgeschoven uit fase 8 en 9), de speler opsplitsen,
    en hoesjes in meerdere formaten.

## Fase 10: de bibliotheek blijft heel als er iets misgaat (D01–D10)

- **Een share die niet is aangekoppeld, maakt je bibliotheek niet "missing".**
  Gaat de NAS-map leeg open (de share is niet gemount) terwijl de bibliotheek
  daar tien of meer nummers kent, dan telt die map als mislukt: er wordt niets
  als ontbrekend gemarkeerd en de scan zegt "is the share mounted?". Eerst
  stond na zo'n scan je hele bibliotheek op missing, en had "Clean up
  missing" alles verwijderd. Haal je de laatste paar bestanden uit een map
  weg, dan worden die gewoon als missing gemarkeerd, zoals altijd.
- **Een scan die halverwege een bestand stopt, laat niets half achter.** Alles
  wat bij één bestand hoort (nummer, medewerkers, genres, album) wordt in één
  keer weggeschreven of helemaal niet. Eerst kon een nummer blijven staan
  zonder medewerkers en genres, en geen latere scan las het opnieuw.
- **Een update van de database stopt niet halverwege.** Het ombouwen van een
  tabel bij het opstarten gebeurt in één stap. Eerst kon een stroomuitval op
  het verkeerde moment een tabel (favorieten, playlists, afspeelstatus) doen
  verdwijnen.
- **Dubbel-cd's zijn één album.** Mappen als `CD1`, `Disc 2` of `disk_03` in
  een albummap horen bij dat album. Voor muziek die al is ingelezen:
  Settings → Library → volledige herscan; favorieten, waarderingen en tags van
  de losse schijven gaan mee naar het samengevoegde album. Tot die herscan
  blijft je bibliotheek zoals hij is.
- **Een kopie op een andere map terwijl de eerste even weg is**, wordt een
  nieuw nummer in plaats van dat het de favorieten en geschiedenis van het
  origineel overneemt.
- **"Clean up missing" ruimt ook waarderingen en tags op** van de verwijderde
  nummers en albums; die bleven meetellen in de filters.
- **Minder werk per scan:** het bijwerken van het aantal nummers per album
  gebeurt in één opdracht in plaats van per album, en het hoesbestand in een
  map wordt één keer per album gelezen in plaats van bij elk nummer.
- **Back-up op de NAS:** het voorbeeld in `docs/backup-restore.md` stond op
  04:00, wanneer je NAS uit staat, en gebruikte de verkeerde containernaam.
  Plan de taak overdag.
- **Ontwikkeling:** `npm run db:generate` en `db:migrate` zijn weg. Ze zouden
  een migratie maken die op elke bestaande database faalt; wijzigingen aan
  het schema staan in `initDatabase`.
- **Gemeten** (`bench:scan`, 5.000 nummers, deze pc, één meting per versie):
  eerste scan 35,5 s tegen 31,5 s, herscan 2,7 s tegen 3,1 s. Geen verschil
  dat boven de meetruis uitkomt; de winst zit in de veiligheid, niet in de
  snelheid.
- **Gecontroleerd:** lint, typecheck en server (101 bestanden, 775 tests, 9
  nieuw) groen. De app zelf is in deze fase niet gewijzigd.
- **Niet gedaan:** de volgorde van de nummerlijst sneller maken en zoeken met
  een index (D09). Dat vraagt eerst een meting met 200.000 nummers op de NAS.

## Na de deploy van fase 7–9: Spotify op een Sonos (10 november)

- **Uit de praktijk:** de Sonos in de Studeerkamer speelt muziek uit de eigen
  bibliotheek, maar Spotify weigert opdrachten voor die speaker van buiten de
  Spotify-app ("restricted device"). De app zegt dat nu zo, met wat je wel
  kunt doen, in plaats van de tekst over Premium.
- **Spotify via de eigen ontvanger (librespot):** er draait nu één omzetter
  naar MP3 voor de hele sessie. Eerst werd die bij elk nummer gestopt en
  opnieuw gestart, waardoor de verbinding met de speaker bij elk nummer werd
  verbroken en een album na één nummer stil zou vallen.
- **De ontvanger onthoudt je Spotify-koppeling** (in de datamap, naast de
  database). Je kiest "AudioServer" één keer in de Spotify-app; na een
  herstart van de NAS hoeft dat niet opnieuw.
- **Volume:** bij een Spotify-nummer op een eigen speaker regelt de schuif
  het volume van de speaker zelf. Eerst ging elke beweging als mislukte
  opdracht naar Spotify.
- **De server stopte bij het tweede Spotify-nummer** (twee keer op de NAS,
  15:08 en 15:11: `Uncaught exception: write EPIPE`). Bij een nieuw nummer
  werd de oude omzetter gestopt terwijl de audio er nog in liep. Dat is
  hetzelfde gebrek als hierboven en dus met dezelfde wijziging opgelost.
  Daardoor kwam de app ook nooit toe aan het sturen van de speaker naar de
  stream. Nagebootst onder Linux: met doorlopende audio stopt het proces, met
  de nieuwe koppeling niet.
- **Gecontroleerd:** lint, typecheck, server (100 bestanden, 766 tests) en
  client (67 bestanden, 342 tests) groen. Niet getest op de NAS.

## Fase 9: beveiliging en streamingdiensten (S01–S12)

- **Radiozenders kunnen niet meer worden omgeleid.** Wie een zender als
  favoriet opsloeg, stuurde ook het stream-adres mee, en de server bewaarde
  dat zonder controle. Elke ingelogde gebruiker kon zo "Radio 538" voor het
  hele huis, ook op de speakers, naar een eigen adres laten wijzen. De server
  zoekt het adres nu zelf op (eigen lijst of radio-browser) en bewaart alleen
  dat. Zenders die al waren opgeslagen blijven staan zoals ze zijn; sla een
  favoriet opnieuw op om hem te verversen.
- **Wat de app naar een speaker stuurt wordt gecontroleerd:** alleen een
  http(s)-adres, tekst als titel, volume 0–100. Onzin gaf eerst een
  serverfout met de ruwe foutmelding.
- **Scrobble-accounts versleuteld.** De sleutel van Last.fm en het token van
  ListenBrainz stonden leesbaar in de database (en dus in elke back-up). Ze
  worden nu versleuteld opgeslagen, net als de tokens van Spotify, Tidal en
  Qobuz; bestaande rijen worden bij de eerste start omgezet. Je hoeft niets
  opnieuw te koppelen. Let op: ze hangen aan `JWT_SECRET`; verander je dat,
  dan koppel je Last.fm en ListenBrainz opnieuw.
- **Elke vraag aan een dienst buiten de deur heeft een tijdslimiet van 15 s**
  (Qobuz, Spotify, Tidal, Last.fm, ListenBrainz, songteksten, hoesjes). Een
  dienst die niet antwoordde, kon een pagina minutenlang laten wachten.
- **Tidal:** verloopt het token terwijl de app open staat, dan wordt het één
  keer vernieuwd in plaats van per verzoek. Is de koppeling ingetrokken, dan
  zegt Settings dat ook, in plaats van "verbonden" terwijl alles mislukt.
- **Spotify Connect-opdrachten** (afspelen, pauze, volume, verplaatsen)
  worden gecontroleerd voordat ze naar Spotify gaan.
- **Minder ruimte voor misbruik door een ingelogde gebruiker:** de pagina die
  controleert of librespot en ffmpeg er zijn, startte bij elk verzoek twee
  programma's en viel buiten de verzoeklimiet; het antwoord wordt nu vijf
  minuten bewaard. De limiet slaat alleen nog eigen hoesjes, eigen audio en
  statusvragen over, niet meer alles met "stream" in het adres. Een tab kan
  niet onbeperkt speakers laten volgen.
- **Spotify via librespot naar een speaker** kon niet werken: de speaker
  kreeg een adres waar hij niet mocht inloggen. Hij krijgt nu het LAN-adres
  van de server met een tijdelijk token. **Nog te testen op de NAS.**
- **Accounts:** inloggen met een onbekende naam duurt even lang als met een
  fout wachtwoord (zo is niet te raden welke namen bestaan). Een verwijderd
  account laat geen waarderingen, tags, bookmarks of API-sleutels achter.
- **Offline-pagina:** "Try again" is een gewone link in plaats van een
  script, zodat de strengere inhoudsregels (CSP) straks aan kunnen.
- **Tests op Windows:** de eerste testdatabase bleef open als een suite een
  tweede opende; daardoor faalde één suite af en toe bij het opruimen.
- **Gecontroleerd:** lint, typecheck, server (99 bestanden, 764 tests, 22
  nieuw) en client (67 bestanden, 342 tests) groen.
- **Niet gedaan, bewust:** de API-sleutel in het MCP-adres blijft mogelijk
  (Grok kan mogelijk geen header meegeven); `docs/mcp.md` zegt nu wat het
  risico is. De CSP staat nog op "alleen melden": omzetten kan pas na een
  week zonder meldingen in het log op de NAS. Foutteksten van diensten in
  Settings blijven zichtbaar, omdat je ze nodig hebt om een koppeling te
  herstellen.

## Fase 8: speakers blijven in de pas met de wachtrij (P01–P13)

- **Een speaker die één zoekronde mist, blijft bekend.** Zoekantwoorden van
  speakers (SSDP, mDNS) gaan soms verloren. De server vergat zo'n speaker
  meteen en meldde hem daarna als "gestopt" terwijl hij doorspeelde: midden in
  een nummer stopte de app, aan het eind sprong de wachtrij een nummer over.
  Nu staat hij als offline in de lijst en verdwijnt hij pas na drie gemiste
  rondes op rij. Een opdracht aan een onbekende speaker meldt een fout in
  plaats van te doen alsof hij lukte.
- **Titels en albums op Sonos en de Cocktail Audio.** De gegevens bij een
  nummer (DIDL-Lite) werden dubbel omgezet: Sonos kreeg tekst in plaats van
  XML, DLNA voor het volgende nummer ook, en bij DLNA brak het huidige nummer
  op elke `&` (in elke stream-URL met `?t=…&zone=…`). Een speaker die dat
  controleerde, weigerde het volgende nummer vooraf, en dan stond naadloos
  afspelen voor die speaker uit. Dit is een waarschijnlijke oorzaak van wat
  op echte hardware nog niet klopte; **nog te testen op je Sonos en Cocktail
  Audio**: zie je titel en album, en gaan overgangen naadloos?
- **Naadloos blijft aan na een wijziging in de wachtrij.** Een trage
  overdracht van "het volgende nummer" die al door een nieuwere was vervangen,
  wiste bij een late fout de nieuwe en zette naadloos afspelen tien minuten
  uit. Daarna speelde soms een nummer twee keer.
- **Herstart tijdens een overgang.** Ging de speaker tijdens een herstart van
  de NAS zelf door naar het volgende nummer, dan liep de wachtrij één nummer
  achter en kwam dat nummer daarna nog eens. De server kijkt nu welk nummer de
  speaker speelt (voor nummers uit de eigen bibliotheek) en loopt mee.
- **Elke vraag aan een speaker heeft een tijdslimiet** (10 s per opdracht,
  3 s voor een apparaatbeschrijving). Een poging die te lang duurt, wordt
  afgebroken in plaats van alleen opgegeven, zodat een tweede poging niet
  naast de eerste op dezelfde speaker draait. Er is nog één herhaallaag in
  plaats van twee.
- **Zoeken naar speakers** gebeurt voor DLNA, Sonos en Volumio tegelijk
  (ongeveer 5 s in plaats van 12) en na een herstart één keer voor alle
  kamers samen in plaats van per kamer.
- **Twee kamers tegelijk** houden elk hun eigen luistersessie: geschiedenis
  en scrobbles van de ene kamer gaan niet meer naar het nummer van de andere.
  Een Sonos die in een groep meespeelt, opent geen sessie voor zijn eigen,
  oude nummer.
- **Minder verkeer naar telefoons:** de positie van een speaker gaat alleen
  naar de tabs die die speaker volgen, niet elke paar seconden naar iedereen.
  De gezondheidscheck meldt een verdwenen of teruggekeerde speaker één keer in
  plaats van elke minuut, en loopt nooit dubbel.
- **Kamers:** een kamer kan niet meer de speaker van een andere kamer
  aansturen (antwoord 409 met de juiste kamer). Een verwijderde kamer stopt
  zijn speaker en laat geen slaaptimer of radio achter. Pauze en hervatten
  via de afspeel-API bereiken ook de speaker. Muziek naar een andere kamer
  verplaatsen stopt de oude speaker één keer, en springt niet naar een
  positie als in de nieuwe kamer intussen iets anders is gekozen.
- **Gecontroleerd:** lint, typecheck, server (98 bestanden, 742 tests, 25
  nieuw) en client (67 bestanden, 342 tests) groen. Elke nieuwe test faalt op
  de code van vóór deze fase. Niet getest op echte speakers.
- **Niet gedaan:** de wachtrij gaat bij elke wijziging nog volledig naar alle
  tabs. Kleinere berichten vragen een aanpassing in de app zelf en horen bij
  fase 11 (C02).

## Fase 7: hygiëne (verbeterplan november, H01–H03)

- **`.env.synology` niet meer in git:** het bestand stond sinds maart in de
  (publieke) repo, met een `JWT_SECRET` van 26 tekens en de adressen van de
  speakers. Dat secret kan niet het secret op de NAS zijn: in productie weigert
  de server alles korter dan 32 tekens. Het bestand blijft lokaal staan; in git
  staat nu `.env.synology.example` met lege waarden. `.gitignore` negeert
  `.env.*` (behalve de voorbeelden) en `*.tar`; `.dockerignore` ook.
- **CI-workflow blijft:** `.github/workflows/ci.yml` was in de werkmap
  verwijderd zonder commit of uitleg, terwijl de CI op GitHub groen draait.
  Teruggezet zoals in HEAD.
- **Opgeruimd:** `NEXT_STEPS.md` (het werk erin, de scanner bij een offline
  NAS, was al gedaan en getest) en een oud `audioserver-qobuz.tar` in de root.
- **Tests op Windows:** de gedeelde testhelper probeert het verwijderen van zijn
  tijdelijke database een paar keer opnieuw. Onder belasting hield Windows het
  net gesloten bestand vast (`EPERM`) en faalde een suite nadat al zijn tests
  waren geslaagd.
- **Gecontroleerd na `npm ci`:** lint, typecheck, server (94 bestanden, 717
  tests) en client (67 bestanden, 342 tests) groen op Windows.

## Fase 6: meten en afronden

- **Bibliotheekscan veel sneller:** gemeten met 50.000 nummers
  (`npm run bench:scan`): eerste scan van 528 s naar 120 s, een herscan
  zonder wijzigingen van 132 s naar 11 s. De scanner zocht elk bestand op
  zonder index, dus het werd trager naarmate de bibliotheek groeide. Het
  schema blijft 21; bij de eerste start na de update worden twee indexen
  gebouwd (enkele seconden). Details: `docs/performance.md`.
- **Uitloggen en een ander account:** een hoes- of streamtoken dat nog
  onderweg was bij het uitloggen, wordt niet meer bewaard voor het volgende
  account (anders bleven hoesjes tot een uur lang weg).
- **Rooktest na een deploy:** `sh scripts/nas-smoke.sh http://localhost:3001 21 <commit>`
  controleert in één keer: server gereed, schemaversie, welke commit draait,
  de webapp met al zijn bestanden, dat de bibliotheek een login vraagt en
  de realtime-verbinding. Alleen lezen, geen login nodig.
- **Snel terug naar de vorige versie:** het runbook bewaart de draaiende
  image als `previous`; terugzetten is één `docker tag` plus
  `docker-compose up -d --no-build` (als het schema niet veranderde).
  Geef de commit mee aan de build (`sudo VCS_REF=<commit> …`), dan laat de
  rooktest zien welke versie draait.
- **Documentatie:** `docs/architecture.md` heeft één tabel met wie sessies,
  sockets, tokens, OAuth, apparaten, timers en releases beheert en wat er
  gebeurt als het misgaat. Verouderde "open vragen" (OpenAPI, MusicBrainz)
  zijn weg; die bestaan al.
- **Niet gedaan:** lijsten in de browser virtualiseren. Pagina's laden per 50;
  pas als een lange lijst op je telefoon merkbaar hapert, heeft dat zin.

## Fase 5: interface (U01–U04)

- **U01:** de volledige speler past op een kleine telefoon (320 px) en
  liggend (667×375): de hoes schaalt mee, knoppen lopen door naar een
  volgende regel en "Up Next" wijkt bij weinig hoogte. Een hoes die niet
  laadt toont ♫ in plaats van een gebroken plaatje.
- **U02 (toetsenbord en schermlezer):** de volledige speler is een echte
  dialoog: focus erin, Tab blijft erin, Escape sluit en de focus gaat terug.
  Spatie/Enter/pijltjes op een knop of tab starten niet meer stiekem de
  speler. Settings-tabs gaan met pijltjes, Home en End. De zoeksuggesties
  melden aan een schermlezer welke regel actief is. De uitvoerkeuze zet de
  focus op de gekozen kamer; Escape sluit alleen die lijst.
- **U03:** meldingen worden voorgelezen (fouten direct, 7 s zichtbaar) en
  liggen boven de speler. Mislukt het laden van albums, artiesten of nummers,
  dan zie je "Could not load …" met "Try again" in plaats van een lege pagina.
- **U04:** "Scan Library" zie je alleen als admin (anderen krijgen "Ask an
  administrator"), en een mislukte start meldt zich. De stappen in Getting
  started openen direct de juiste Settings-tab. Een album zonder hoes heeft
  leesbare tekst en een naam voor schermlezers. Een gekozen speaker die even
  weg is, heet "Not found" in plaats van "Browser".

## Fase 4: losse fouten opgelost (B10–B15, watcher, paginering)

- **B15:** genres met `%`, een letterlijke `%26`, accenten of een `/` openen
  hun eigen pagina; `100%` gaf een foutscherm.
- **B10:** Radio 538 en Radio Veronica spelen weer direct uit de lijst
  Featured; opgeslagen favorieten en wachtrijen blijven werken.
- **B12:** een nieuw wachtwoord mag maximaal 72 bytes zijn (bcrypt leest niet
  verder); je krijgt een duidelijke melding. Bestaande langere wachtwoorden
  blijven gewoon inloggen.
- **B13:** AC/DC blijft één artiest ("Simon / Garfunkel" met spaties wordt nog
  wel gesplitst). Albumgenres volgen de nummers: hertag je alles van Rock naar
  Jazz, dan verdwijnt Rock uit de filters. Voor al ingelezen muziek:
  Settings → Library → volledige herscan.
- **B11:** M3U-import kiest nooit meer een verkeerd nummer ("song.flac" is
  niet "other-song.flac"); bij twee albums met "01.flac" beslissen de map of
  de #EXTINF-regel, en anders wordt de regel overgeslagen en gemeld. De import
  leest de bibliotheek één keer en is één geheel. Export werkt met elke
  playlistnaam (emoji, Japans, aanhalingstekens).
- **B14:** hetzelfde bestand met andere slashes (`\` of `/`, of een anders
  ingevoerde bibliotheekmap) blijft één nummer, met zijn favorieten en
  geschiedenis.
- **Watcher:** reageert ook op verplaatste mappen en nieuwe hoesjes, niet op
  Synology's `@eaDir` en de prullenbak; een wijziging tijdens een scan krijgt
  daarna nog één scan.
- **Paginering en radio:** `limit=-1` gaf de hele geschiedenis; de
  zoekcache van de radio is begrensd en de zendergids heeft een time-out.

## Fase 3: inlog en updates zijn bestand tegen storingen (B05–B08)

- **B05:** herstart de NAS, of is je telefoon even offline, dan blijf je
  ingelogd. De app toont "AudioServer is not reachable right now", probeert
  het elke 5 s opnieuw (en direct als je weer online bent of de app opent) en
  gaat verder waar je was. Alleen als de server zegt dat de sessie niet meer
  geldig is (401), log je uit.
- **B06:** de realtime-verbinding (Socket.IO) stuurt bij elke herverbinding
  het actuele token. Weigert de server de verbinding, dan vraagt de app eerst
  of je login nog geldig is, in plaats van je meteen uit te loggen.
- **B07:** `npm run dev` stuurt `/socket.io` (ook WebSocket) door naar de
  server, zodat realtime-updates ook in de ontwikkelomgeving werken.
- **B08:** een nieuwe app-versie wordt alleen geïnstalleerd als de pagina en
  alle scripts en stylesheets binnen zijn; anders blijft de werkende versie
  staan. De cache heet nu naar de inhoud van de versie, dus twee builds met
  dezelfde naam (`local`) delen geen cache meer. Een ontbrekend icoon houdt
  een update niet tegen.

## Fase 2: afspelen op de speakers klopt met de wachtrij (B02, B03, B09)

- **Terugspoelen naar het begin** laat de wachtrij niet meer naar het volgende
  nummer springen. De server vraagt de speaker welke URL hij speelt (Sonos en
  DLNA melden die), en weet zo of het een nieuw nummer is of hetzelfde.
  Meldt een speaker niets, dan telt een terugspoelopdracht van de server zelf
  in de laatste 15 s als terugspoelen.
- **Wachtrij wijzigen terwijl er een nummer klaarstaat** (verwijderen,
  "volgende afspelen", shuffle, herhalen): de speaker krijgt meteen het juiste
  volgende nummer, of vergeet het als er niets meer volgt.
- **Slaaptimer "stop na dit nummer"**: de speaker vergeet zijn klaarstaande
  nummer, en als de kamer stopt krijgt de speaker zelf ook een stopopdracht.
  Eerder stopte alleen de app en kon de speaker doorspelen.
- **Een bron die niet antwoordt** (Qobuz, radio) houdt een kamer niet meer
  eindeloos op "laden": na de time-out volgt overslaan of stoppen, en een laat
  antwoord start geen verkeerd nummer meer.
- **Een speaker die van het netwerk is verdwenen**: de server zoekt nog één
  keer en meldt het dan, in plaats van te doen alsof hij speelt.
- Nog te testen op je echte Sonos en Cocktail Audio: of ze bij terugspoelen en
  bij het automatisch overgaan de juiste URL melden.

## Fase 1: veilige koppeling met Spotify en Tidal (B04)

- Elke klik op **Connect** start één koppelactie met een willekeurige
  `state`, gebonden aan jouw sessie, de dienst en het terugkeeradres, tien
  minuten geldig en één keer bruikbaar. Een terugkeerlink zonder of met een
  andere `state` (bijv. een link die iemand je stuurt) koppelt niets en zegt
  waarom; klik dan opnieuw op Connect.
- Tidal bewaart zijn PKCE-sleutel per koppelactie, niet meer één voor de hele
  server: twee pogingen tegelijk zitten elkaar niet meer in de weg.
- Je bestaande Spotify-koppeling blijft werken; dit geldt alleen voor nieuwe
  keren koppelen. Koppel via hetzelfde adres als waar je de app opent
  (`https://kwaichangmusic.synology.me`).

## Fase 1: favorieten van iedereen blijven behouden (B01)

- Herkent de scanner een verplaatst of opnieuw gevonden bestand als hetzelfde
  nummer (relink), of neemt een nieuwe albummap het over van de oude, dan
  verhuizen **favorieten, waarderingen en tags van iedere gebruiker apart**
  mee. Voorheen verdwenen alle favorieten van het oude nummer zodra iemand
  anders het nieuwe als favoriet had, en bleven waarderingen en tags achter.
- Had iemand beide versies gemarkeerd, dan blijft die persoon één favoriet
  houden, en de waardering van de nieuwe versie.
- Gegevens die vóór deze versie al verdwenen zijn, komen niet terug; daarvoor
  is een back-up nodig.

## Analyse en verbeterplan, fase 0: betrouwbare basis

- De Windows-specifieke testfouten uit de analyse aangepakt (hier op Linux
  getest, niet op Windows zelf): de scannertests bouwen het verwachte pad
  zoals de scanner (`root + "/" + bestand`), de covertest gebruikt
  `path.join`, en de importvolgordetest sluit de database vóór het opruimen
  (Windows weigert een open bestand te verwijderen).
- De opstarttest leest geen `.env` meer (`AUDIOSERVER_SKIP_DOTENV=1`), dus
  geen echte provider-sleutels of -accounts tijdens tests, en zoekt geen
  Volumio's op het netwerk.
- `AGENTS.md` en `CLAUDE.md` beschrijven Spotify, Qobuz, Sonos, DLNA en Volumio
  niet langer als "stubs" of "mock devices".
- In CI (Linux, Node 22 en 24) waren lint, typecheck, tests, build en de
  Docker-controle al groen. De op de Windows-pc lokaal verwijderde CI-workflow
  staat gewoon in de repository.

## Spotify-albums in je bibliotheek

- Op een Spotify-albumpagina staat **+ Add to library**, zoals bij Qobuz. Het
  album komt tussen je eigen albums, onder de artiest die je al hebt (bijv.
  Miles Davis van een cd en van Spotify samen). Hoes en gegevens worden
  bewaard, dus de bibliotheek vraagt Spotify niets. **In library ✓ · Remove**
  haalt het eruit; op Spotify blijft het staan.
- Afspelen in een kamer met een speaker gaat via **Spotify Connect**: de
  speaker speelt het hele album zelf, vanaf het aangeklikte nummer. Dat geldt
  ook voor Spotify-albums buiten de bibliotheek, als je de app op een
  speakerkamer hebt staan. De kamer toont het en Homey/Grok kunnen het
  bedienen; de app hoeft niet open te blijven.
- Homey/Grok: "speel album Kind of Blue in de Woonkamer" vindt ook een
  Spotify-album uit de bibliotheek en speelt het via Spotify Connect.
- Een wachtrij die de server zelf speelt (artiest, playlist) slaat
  Spotify-nummers over: die kunnen alleen via Spotify Connect spelen.

## Kamers tonen wat Spotify er speelt

- Speelt Spotify op de speaker van een kamer (gestart via Homey, Grok of
  "Play in"), dan tonen de kamerkiezer en Settings → Rooms "Spotify playing ·
  <nummer>" in plaats van een gestopte wachtrij.
- In de app staat boven de speler een balkje voor de kamer die je bedient: wat
  Spotify daar speelt (met hoes), met vorige, pauze/afspelen en volgende.
- De server kijkt elke 15 s bij Spotify, en kort na elk commando. Gaat Spotify
  naar een ander apparaat, dan laat de kamer het los. Spotify speelt per
  account op één apparaat, dus start je Spotify in een tweede kamer, dan stopt
  de eerste.
- Ook `list_rooms` (Grok/Jarvis) en `/api/control/rooms` tonen Spotify per
  kamer.
- **Move to…** werkt nu ook voor Spotify: Spotify geeft het afspelen zelf door
  aan de speaker van de andere kamer, met wachtrij en positie. Dat kan via het
  balkje, de speler, `move_music` (Grok) en `/api/playback/transfer`.

## Je Spotify-playlists in AudioServer

- Een Spotify-playlist speel je ook af met **Play in <kamer>**: de speaker
  speelt de hele playlist zelf via Spotify Connect. Dat werkt ook voor
  playlists die je volgt maar niet zelf maakte. Daarvan laat Spotify
  (ontwikkelmodus) de nummers niet zien; de pagina zegt dat nu.
- Herstel: na één geweigerde playlist (403) schakelde AudioServer blijvend over
  op een oude Spotify-route, waardoor daarna ook je eigen playlists faalden.
- Playlists toont onder je eigen playlists een blok **Spotify** met al je
  Spotify-playlists (met hoes en aantal nummers), zodra Spotify gekoppeld is.
- Een Spotify-playlist opent als eigen pagina: alleen lezen (Spotify beheert
  hem), met **Play All** en klikken op een nummer om daarvandaan te spelen.
  Afspelen gaat zoals elk Spotify-nummer: in de browser of via Spotify Connect
  op een speaker.
- Alle playlists, niet alleen de eerste 50 (tot 200), en het aantal nummers
  klopt ook na Spotify's wijziging van februari 2026.
- Lange playlists komen helemaal binnen (per 100, tot 1000 nummers).
- Koppelen vraagt Spotify nu ook toestemming om je playlists te lezen
  (`playlist-read-private`, `playlist-read-collaborative`). Wie al gekoppeld
  was, ziet op Playlists de melding om Spotify opnieuw te koppelen
  (Disconnect, daarna Connect). Weigert Spotify het koppelen daardoor, dan biedt
  de foutpagina "Try again without playlists": afspelen werkt dan nog, de
  playlists niet.

## Spotify in een kamer, vanuit de server (Homey, Grok, Jarvis)

- `play` met `source: "spotify"` (in `/api/control/play` en de MCP-tool) speelt
  een Spotify-playlist, -album of -artiest op de speaker van de kamer via
  **Spotify Connect**. Sonos en CocktailAudio halen de muziek zelf bij Spotify;
  er gaat geen audio via de NAS.
- De speaker wordt op naam gevonden tussen Spotify's apparaten (naam van de
  kamer of van de speaker). Niet gevonden of twijfel: een melding met de namen
  die Spotify ziet.
- AudioServer laat de speaker eerst los als hij er zelf speelde. Daarna gaan
  pauze, verder, volgende/vorige, volume en "wat speelt er" naar Spotify, zolang
  Spotify daar nog speelt.
- De playlistlijst (control en MCP) toont ook je Spotify-playlists.

## Wachtwoord vergeten: herstellen op de NAS

- `npm run user:password` in de container toont de gebruikersnamen, en met
  een naam erachter stel je een nieuw wachtwoord in (twee keer typen,
  onzichtbaar). Alle sessies van die gebruiker worden afgemeld; API-sleutels
  blijven werken. Stappen in `DEPLOY_SYNOLOGY.md`, §7.

## Beveiligingsupdates pakketten en nettere MCP-verbinding

- Pakketten bijgewerkt (alleen versies van minstens twee weken oud): onder
  meer `music-metadata` (een kapot MP4- of MKV-bestand kon de scanner laten
  vastlopen), `body-parser`/`express`/`qs`, `zod`, de MCP-SDK, `undici`,
  `vite`/`vitest` en `shell-quote`. `npm audit --omit=dev` meldt alleen nog
  `ip` via `node-ssdp`; dat raakt ons niet (alleen `ip.address()` wordt
  gebruikt, de kwetsbare `isPublic` niet) en er bestaat geen gerepareerde
  versie. Wat overblijft zit in ontwikkelgereedschap (drizzle-kit,
  typescript-eslint).
- `/.well-known/oauth-…` en `/.well-known/openid-configuration` geven nu een
  nette 404 in JSON in plaats van de webpagina. MCP-clients zoals Grok zoeken
  daar naar OAuth en konden op de webpagina vastlopen.

## AudioServer als MCP-server voor Grok en Jarvis — stap 3

- `/mcp` (Streamable HTTP, zonder sessies): kamers, playlists, zoeken, wat
  speelt er, afspelen op naam, pauze/verder/stop, volgende/vorige, volume en
  muziek naar een andere kamer verhuizen, als MCP-tools.
- Alleen met een API-sleutel: als header, of in het adres (`/mcp/as_…`) voor
  clients zonder headers. Sleutels in het adres komen niet in het log.
- Handleiding voor Grok (Connectors → Custom) en Jarvis: `docs/mcp.md`.

## Eenvoudige commando's voor Homey, Grok en Jarvis — stap 2

- `/api/control`: playlist, album of artiest afspelen in een kamer op naam
  (zonder hoofdletters/accenten), pauzeren, verder, stoppen, volgende, vorige,
  volume, wat speelt er, kamers en playlists. Werkt met een API-sleutel.
- Elk commando bedient de sessie én de speaker zelf (pauze en volume bereikten
  de speaker eerder alleen via een open app).
- Verkeerde naam → foutmelding met de namen die wél bestaan.
- Handleiding met een Homey-flow: `docs/control-api.md`.

## API-sleutels voor assistenten (Grok, Jarvis, Homey) — stap 1

- Settings → Account → **API keys**: een sleutel per toepassing maken (één
  keer getoond, alleen als hash bewaard) en intrekken.
- Een sleutel bedient `/api/playback` en leest bibliotheek, playlists, Home en
  zoeken bij providers; verder niets, en geen admin-acties, ook niet als een
  admin hem maakte. Meesturen als `Authorization: Bearer as_…` of
  `X-API-Key: as_…`.

**Deploy:** schemaversie 21 (`api_keys`) — eerst een back-up.

## Voortgang van "Fetch covers/images" in de pagina

- Settings → Library toont een voortgangsbalk ("316 of 1262 albums · 200 found
  · 25%") en daarna het resultaat. Ook na herladen of op een ander apparaat:
  de pagina vraagt de server waar de taak is. De knop staat uit zolang de taak
  loopt.

## Fix — "Fetch covers/images" overspoelde Spotify

- Beide taken vragen Spotify om een plaatje voor elk album of artiest zonder
  plaatje. Samen gestart wachtten ze op hetzelfde moment en riepen ze tegelijk
  aan; na een rate-limit gingen ze door met aanroepen die direct faalden (en
  niets vonden), met een foutregel per aanroep.
- Nu één rij voor beide taken, een Spotify-pauze wordt uitgewacht, de
  tussenpauze verdubbelt daarna (tot 10 s), en tijdens een pauze geen
  foutregels meer.

## Fix — een lange playlist op een speaker viel terug naar het vorige album

- De server weigerde een playlist van een paar honderd nummers (limiet van
  100 kB per verzoek, gemeld als 500). De app speelde dan zelf nummer 1 op
  de Sonos, maar de server hield de album-wachtrij en ging daarmee verder.
- De app stuurt nu alleen wat de speler leest (geen bestandspaden of
  playlistvelden meer); de server neemt tot 2 MB aan; een te groot verzoek
  krijgt 413 met uitleg in plaats van 500.
- Weigert de server toch, dan start de app op een speaker niets zelf: een
  melding, en de speaker speelt door wat hij had.

## Fix — opgehaalde covers en artiestfoto's overleven een rebuild

- "Fetch covers" en "Fetch images" schreven naar `/app/data/covers`, in de
  container zelf. Elke `docker-compose up --build` maakte een nieuwe container
  en gooide alles weg. Ze staan nu naast de database (`/data/covers`, in het
  volume). `COVER_CACHE_DIR` blijft voorgaan als die gezet is.
- **Na de volgende deploy:** één keer opnieuw ophalen, daarna blijft het.

## R10.3 — Opzet besluitdocument (verbeterplan 2)

- `docs/r10-besluit.md`: meetprotocol, beslisregels en lege velden voor de
  NAS-meting en de keuze.
- Settings → Rooms → _Conversion trial_: zet het spelende nummer om (één of
  twee tegelijk) en toont CPU per minuut muziek en piekgeheugen.

## R10.2 — Volume-egalisatie op speakers (verbeterplan 2)

- Per kamer in Settings → Rooms: egaliseren alleen bij conversie
  (standaard), nooit, of altijd (album of track). "Altijd" maakt het pad
  niet meer bit-perfect; de app en het audiopad zeggen dat.
- ReplayGain uit de bibliotheek, begrensd door de piek (geen clipping); bij
  16 bit met dither. Geen EQ.

**Deploy:** schemaversie 20 (`zone_audio`) — eerst een back-up.

## R10.1 — Formaatadaptatie voor speakers (proef, verbeterplan 2)

- Een speaker die zelf zegt dat hij het bronformaat niet speelt (bijvoorbeeld
  alleen MP3), krijgt een conversie van de NAS: MP3 320 (standaard) of WAV
  (`TRANSCODE_TARGET=wav`). Andere speakers krijgen het originele bestand.
- Het audiopad noemt de conversie en waarom.
- Elke conversie wordt gemeten (CPU en geheugen):
  `GET /api/playback/transcodes`.
- Uitzetten: `TRANSCODE_FOR_SPEAKERS=false`.

## R09.4 — Volumio vindt zichzelf (verbeterplan 2)

- Volumio-spelers die zich op het netwerk aankondigen (mDNS, `_Volumio._tcp`)
  worden gevonden zonder `VOLUMIO_DEVICES`, met hun eigen naam.
  `VOLUMIO_MDNS=false` zet dat uit.
- Volumio krijgt geen nummer vooraf: de REST-API heeft daar geen betrouwbare
  actie voor. De server start elk nummer zelf.
- Fix: de slaaptimer stopt nu ook de speaker, niet alleen de sessie.

## Fix — Volumio stopte na één nummer

- De server dacht dat Volumio het volgende nummer vooraf had gekregen (het
  verzoek keerde stil terug zonder iets te doen), wachtte tot Volumio het
  zelf startte, en dat gebeurde nooit. Nu zegt de driver dat hij het niet
  kan, en start de server elk nummer zelf aan het eind van het vorige.

## R09.1 — Sonos-groepen (verbeterplan 2)

- "Group…" in de speler laat andere Sonos-kamers in sync meespelen of haalt
  ze eruit. Het volume op de leider is het groepsvolume.
- Een kamer in een groep is niet apart bestuurbaar (409 met uitleg); de speler
  zegt "With Kitchen" en biedt "Steer Kitchen" en "Leave the group".
- Groeperen in de Sonos-app verschijnt binnen een minuut.
- Fix R09.2: de oude speaker krijgt nu echt een Stop na "Move to…" (hij
  speelde door).

## Fix — lengte 0:00 op een externe speaker

- Veel renderers melden "0:00:00" als lengte van een stream die ze niet
  kunnen meten; de speler toonde dan 0:00. Nu toont hij de lengte uit de
  bibliotheek. Het einde van een nummer bepaalde de server al zelf, dus
  doorspelen werkte al goed.

## R09.2 — Zone-overdracht (verbeterplan 2)

- "Move to…" in de speler verplaatst de muziek naar een andere kamer:
  wachtrij, huidig nummer, positie, shuffle, herhalen en radio gaan mee, de
  oude kamer stopt. Werkt over protocollen heen (Sonos → DLNA), want het is
  een overdracht, geen synchronisatie (`POST /api/playback/transfer`).
- Kan de nieuwe speaker niet binnen een nummer springen, dan speelt hij het
  nummer vanaf het begin en zegt de app dat.
- Een browserkamer of Spotify Connect kan geen doel zijn; de slaaptimer
  blijft bij de oude kamer.

## R08 — Radio en ontdekken (verbeterplan 2, sprint R08)

**Radio per zone** (`server/src/services/library-radio.ts`, schemaversie 19)

- Als de wachtrij leegloopt speelt de kamer door met verwante muziek uit de
  bibliotheek (Last.fm-verwantschap, genre, tags), en zegt waarom.
- Nooit iets onspeelbaars, niets opnieuw binnen 50 nummers; geen kandidaat →
  netjes stoppen met uitleg.
- "Start radio" in elk speelactiemenu en op de artiestpagina; radio-knop in de
  speler.

**Home als overzicht**

- Verder luisteren (met positie), de mix van vandaag (zonder extern account,
  de hele dag dezelfde), For you (ListenBrainz, alleen speelbaar), nieuw in je
  bibliotheek, genres voor jou met genre-radio.

**Discover en tests**

- Hoezen, "speel wat in je bibliotheek staat" per lijst, uitleg verbergbaar.
- Tests voor radio (nooit onspeelbaar, niets binnen 50, netjes stoppen) en
  profielscheiding.

**Deploy:** schemaversie 19 (`zone_radio`, `radio_picks`) — eerst een back-up
van het volume.

## R07 — Eén bibliotheek: Qobuz in de collectie (verbeterplan 2, sprint R07)

**Toevoegen aan de bibliotheek** (`server/src/services/qobuz-library.ts`, schemaversie 18)

- Qobuz-albums en -tracks als gewone bibliotheekrijen met bronverwijzing; ze
  staan tussen je albums, spelen op elke kamer en een herscan laat ze staan.
- Hersteld: tags en sterren in de kop van een lokaal album (sinds R06 onzichtbaar).

**Sync met Qobuz-favorieten**

- Toevoegen in de app = favoriet op Qobuz, en andersom; verwijderen op Qobuz
  wacht op jouw "Keep" of "Remove" in Instellingen.
- Ingetrokken titels worden "not on Qobuz", gedimd zoals een ontbrekend bestand.

**Playlists over bronnen heen**

- Elk item noemt zijn bron (`qobuz:track:123`); een gemengde playlist is na
  een herstart identiek.

**Eén bibliotheek**

- Focus filtert op bron (Local / Qobuz); de artiestpagina toont beide met
  badge; Versies toont toegevoegde Qobuz-edities.

**Deploy:** schemaversie 18 (`source_ref`, `qobuz_album_sync`) — eerst een
back-up van het volume. De eerste sync met de Qobuz-favorieten draait 30 s na
de start en voegt al je Qobuz-favorieten aan de bibliotheek toe.

## R06 — Tags, favorieten overal, waarderingen (verbeterplan 2, sprint R06)

**Tags** (`server/src/services/tags.ts`, schemaversie 17)

- Eigen labels op albums, artiesten, tracks en playlists. Van jou om te
  bewerken; gedeeld = leesbaar voor het huishouden, niet bewerkbaar; anders 404.
- "Speel" op een tag speelt de tracks, albums en artiesten die hij bevat.
- "Add tag" in elk speelactiemenu; tagpagina's met Play/Shuffle; tags in de
  zijbalk, als chips op album- en artiestpagina, en als Focus-facet.

**Het hart overal**

- Op elke trackrij en op album- en artiestkaarten, uit één gedeelde store:
  één verzoek per lijst, en aan op één plek is aan op alle plekken.

**Waarderingen**

- 1–5 sterren per track en album, persoonlijk; Focus-facet "Your stars" en
  sorteersleutel "My rating".

**Deploy:** schemaversie 17 (tags, tag_items, ratings) — eerst een back-up van
het volume.

## R05 — Focus: sorteren, filteren, bookmarks (verbeterplan 2, sprint R05)

**Eén filtertaal voor elke lijst** (`server/src/services/focus.ts`)

- `GET /api/library/albums`, `/artists` en `/tracks` nemen `sort` (titel,
  artiest, jaar, toegevoegd, laatst gespeeld, plays, duur) en filters op genre,
  jaren, formaat, kwaliteit (lossless/hi-res), bron, label, componist,
  favoriet, recent gespeeld, recent toegevoegd en nooit gespeeld. Meerdere
  waarden binnen één filter zijn OR, filters onderling AND.
- `GET /api/library/albums/facets` geeft per waarde hoeveel albums je zou
  krijgen, geteld met alle filters behalve die van de facet zelf — een menu,
  geen bonnetje.
- Luistergegevens zijn persoonlijk: "nooit gespeeld" betekent door jou.
- Niets uit het verzoek komt als tekst in SQL; onbekende sorteringen of
  waarden worden genegeerd, niet geweigerd. Zonder query zijn de lijsten
  precies wat ze waren.
- "Verberg dubbele edities": één rij per release group (of artiest + titel),
  de hoogste kwaliteit wint.
- Benchmark uitgebreid met Focus-vragen; twee knelpunten opgelost (dubbele
  edities kwadratisch, facetten die tien keer de luistergeschiedenis lazen).
  Nieuwe index `idx_listening_user_track`. Alle Focus-vragen p95 ≤ 135 ms op
  50 000 tracks in de container.

**Focus-paneel** (`client/src/components/FocusPanel.tsx`)

- Op Albums, Artiesten en een nieuwe Tracks-pagina: sheet op de telefoon,
  zijpaneel op desktop, chips met aantallen per facet, sorteren met richting.
- Actieve filters als verwijderbare chips boven de lijst; "Wis alles" laat de
  sortering staan.
- De query staat in de URL: deelbaar, overleeft herladen, terugknop maakt een
  filter ongedaan.
- "Speel alles" en "Shuffle" op het gefilterde resultaat (max. 1000 tracks).
- Genres: "Verfijn in Focus" opent Albums met dat genre aan.

**Bookmarks en slimme playlists als opgeslagen vragen** (schemaversie 16)

- "☆ Save" in de Focus-balk: als bookmark (zijbalk en "Meer"), als nieuwe
  slimme playlist, of als extra OR-groep bij een bestaande.
- Slimme playlists zijn Focus-vragen: OR-groepen, één sortering, een limiet
  tot 1000. De pagina toont de groepen in woorden met "Open in Focus".
- Oude zes-veld-regels zijn een deel van de Focus-taal geworden; de migratie
  maakt van elke oude playlist één groep die dezelfde tracks geeft (getest
  tegen de oude query). Oude clients kunnen nog `rules` sturen.

**Zoeken zonder accenten** (`server/src/utils/search-text.ts`)

- "Dvorak" vindt Dvořák, "Bjork" Björk; genres zijn doorzoekbaar voor albums,
  componist en dirigent voor tracks.
- Gevouwen kolommen, bijgehouden door triggers (ook voor genres en credits);
  bestaande rijen worden bij de start één keer gevuld.
- Benchmark: zoeken p95 ≈ 34 ms op 50 000 tracks.

**Deploy:** schemaversie 16 (bookmarks, definities, zoekkolommen) — maak
eerst een back-up van het volume. De eerste start vult de zoekkolommen en
zet bestaande slimme playlists om.

## R04 — Artiest en album zoals Roon (verbeterplan 2, sprint R04)

**Biografieën via identiteit, met bron en licentie** (`server/src/services/artist-bio.ts`)

- De route ligt vast en is bij elke stap identiteit, geen naam: MBID →
  MusicBrainz-url-relatie → Wikidata-item → Wikipedia-samenvatting, Nederlands
  eerst, Engels daarna. Een doorverwijspagina is een lijst andere pagina's en
  wordt overgeslagen. Pas als die keten er niet is, komt de Last.fm-wikitekst —
  op MBID als die er is, want op naam vind je bij "Genesis" of "Nirvana" zo een
  naamgenoot.
- Wat getoond wordt draagt altijd bron, link en licentie: Wikipedia en de
  Last.fm-wiki zijn beide CC BY-SA, en dat vraagt precies dat.
- Cache in `artist_bios` (schemaversie 15): een maand voor een treffer, drie
  dagen voor een misser. Een tweede bezoek kost nul verzoeken; een verversing
  die niets vindt houdt de oude tekst in plaats van een leeg vlak.
- fanart.tv optioneel achter `FANART_API_KEY`, op MBID — kan dus geen foto van
  een naamgenoot geven. Spotify blijft de terugval. Beide sleutels staan in
  `.env.example`.

**Artiestpagina op de credits** (`client/src/pages/ArtistPage.tsx`)

- Een gast op één track heeft nu een echte pagina: "Verschijnt op" met de rol
  die ze daar hebben. Eigen releases gesplitst in Albums, Singles & EP's en
  Compilaties, op jaar (oorspronkelijk jaar eerst) of op titel.
- "Singles & EP's" is een vuistregel en zegt dat op de pagina: hooguit zes
  tracks en korter dan dertig minuten.
- Kopbeeld, biografie ingeklapt tot vier regels, jouw eigen meest gespeelde
  nummers (alleen wat nu kan spelen), en "Start radio" zichtbaar maar uit tot
  R08 — liever een knop die zegt waarom dan een die niets doet.

**Albumpagina met credits, versies en werken** (`client/src/pages/AlbumPage.tsx`)

- Releasedatum, label en catalogusnummer in de kop; credits per rol met links.
- **Versies**: andere edities in de bibliotheek (zelfde release group, of
  zelfde artiest en titel met een andere editie) en hetzelfde album op Qobuz
  met de beste kwaliteit die Qobuz biedt — de provider gooide die gegevens
  eerst weg. Een Qobuz-versie in hogere resolutie is als zodanig gemarkeerd en
  start vanaf de lokale albumpagina. Een Qobuz die niet verbonden is of niet op
  tijd antwoordt staat er zo bij; "geen andere versies" wordt nooit beweerd op
  basis van stilte.
- Klassiek: tracks gegroepeerd onder hun werk, met het deel in plaats van de
  herhaalde werktitel.

**Componisten** (`/composers`, `client/src/pages/ComposersPage.tsx`)

- Een componist maakte geen van de opnames en staat op allemaal, dus de pagina
  is per werk ingedeeld, met elke opname eronder en speelbaar vanaf het
  aangeklikte deel. Tracks zonder werktag staan onder "Overige stukken" in
  plaats van te verdwijnen. In de zijbalk onder Bibliotheek.

Tests: `artist-bio.test.ts` (10), `artist-page.test.ts` (5),
`album-page.test.ts` (8), `composers.test.ts` (3) aan de serverkant en
`artist-page`, `album-page` en `composers-page` aan de clientkant — 471
servertests (1 bewust overgeslagen), 234 clienttests.

## R03 — Identiteit en credits (verbeterplan 2, sprint R03)

**Namen worden relaties** (`server/src/db/schema.ts`, `server/src/db/index.ts`)

- Artiesten, albums en tracks krijgen hun MusicBrainz-id's; een release en zijn
  release group staan apart, want twee persingen van één album delen de groep
  en niet de release. Albums krijgen label, catalogusnummer, releasedatum en
  oorspronkelijk jaar; tracks krijgen ISRC, BPM en het werk met zijn deel — de
  twee velden die een klassiek album nodig heeft voordat R04 een werk met zijn
  delen kan tonen.
- `track_artists` is de relatie ónder de weergavetekst. `tracks.artist_name`
  blijft letterlijk wat de tag zei, want dat is wat een luisteraar leest; de
  tabel zegt wie er op een track staat en in welke hoedanigheid (main,
  featured, componist, dirigent, uitvoerende, producer). Daarmee heeft een gast
  op één track van één album eindelijk een eigen pagina met "verschijnt op".
- `album_genres` en `track_genres` maken een meervoudige genretag een
  verzameling waar een facet op kan filteren. Schemaversie 13; bestaande tracks
  krijgen meteen hun hoofdartiest als relatie, anders zou "verschijnt op" leeg
  zijn tot iemand een geforceerde herscan doet — dat lijkt stuk in plaats van
  ongescand.

**De scanner leest wat er al in de bestanden staat** (`server/src/services/scanner.ts`)

- MusicBrainz-id's, label, catalogusnummer, datum, oorspronkelijk jaar, ISRC,
  BPM, werk en deel, en álle genres. Een met Picard getagde map is dus
  geïdentificeerd zonder één netwerkverzoek; een ongetagde map blijft eerlijk
  leeg. Scanversie 3, dus de bibliotheek wordt één keer opnieuw gelezen.
- "feat.", "ft.", "featuring" en "with" markeren een gast: de naam erachter
  wordt een featured-credit terwijl de weergavenaam onaangeroerd blijft.
  **Bewust niet gesplitst op "&" of "and"** — "Simon & Garfunkel", "Earth, Wind
  & Fire" en "Nick Cave and the Bad Seeds" zijn elk één act, en een bibliotheek
  vol halve artiesten is erger dan niet splitsen. Een tag die werkelijk twee
  acts bedoelt, scheidt die vrijwel altijd met ";" of "/", en daarop wordt wel
  gesplitst.
- Albumidentiteit wordt aangevuld maar nooit met niets overschreven: één
  ongetagd bestand mag de MBID niet wissen die een eerder bestand vastlegde.
  Een hoesbestand naast de muziek (folder/cover/front) gaat vóór de ingesloten
  afbeelding, die meestal een duimnagel is.

**Identificeren, en weigeren te gokken** (`server/src/services/identify.ts`, `musicbrainz.ts`)

- Een achtergrondjob (admin) zoekt albums zonder MBID op artiest, titel én
  aantal tracks — dat laatste in de query, zodat één album niet matcht met een
  boxset. Koppelen gebeurt alleen bij precies één kandidaat die op alle drie
  klopt met een score van minstens 90. Meerdere persingen van hetzelfde album
  blijven één antwoord (dezelfde release group); twee écht verschillende
  releases zijn een keuze, en die is van de beheerder.
- Die terughoudendheid ís de functie. Een verkeerde MBID zet het label, de
  datum en de credits van een ánder album op het jouwe, en R04, R07 en de
  ListenBrainz-matching zouden daarop verder bouwen. Twijfelgevallen komen
  daarom in Settings → Library te staan, met per kandidaat label,
  catalogusnummer, datum en aantal tracks, een keuze per stuk en "geen van
  deze". Een handmatig gekozen id wordt opnieuw opgezocht voordat het wordt
  opgeslagen.
- Eén deur naar MusicBrainz: de limiet van één verzoek per seconde staat nu op
  één plek. De hoesjob had zijn eigen teller, dus twee jobs zouden samen het
  dubbele doen terwijl beide dachten netjes te zijn; die job wacht nu in
  dezelfde rij en vraagt, als het album zijn release al kent, de Cover Art
  Archive direct op in plaats van opnieuw te zoeken.
- ListenBrainz-matching gebruikt een id waar het dat heeft (artiest, release,
  release group, en het recording-id in een JSPF-identifier) en de naam alleen
  als terugval. Schemaversie 14 voor `album_identity_candidates`.

Tests: `identify.test.ts` (13 gevallen: de keuzeregels, koppelen met
releasedata, twee releases naar de beheerder, niets gevonden, al
geïdentificeerd, de handmatige keuze en een geweigerd id, adminrechten en de
spreiding van één seconde), acht nieuwe scannergevallen op tagprofielen,
vier migratiegevallen en `identify-section.test.tsx` — 445 servertests (1
bewust overgeslagen), 221 clienttests.

## Fix — slaaptimer werd overgeslagen door "speel hierna"

**Wat er mis was** (`server/src/services/playback.ts`)

- Bij het samenvoegen van E01 met master kreeg `peekNext()` de juiste regel —
  bij een grens waar de muziek stopt wordt niets vooruit doorgegeven — maar
  `advance()` niet. Daar startte een expliciete "speel hierna" nog vóór de
  slaaptimer aan bod kwam, dus met een belofte in de wachtrij vuurde "stop na
  dit album" (en "na de wachtrij") nooit af. De twee paden waren het ook
  onderling niet eens: `peekNext()` gaf niets door, `advance()` startte wel.
- `advance()` laat de slaaptimer nu beslissen vóór de belofte, en beoordeelt
  daarbij het **beloofde** nummer — niet het item dat toevallig ná het huidige
  staat. Stoppen verbruikt de belofte niet: die is morgen nog het volgende
  nummer.

Tests: vijf nieuwe gevallen in `sleep-timer.test.ts` voor E01 × R01 (ver
weggeschoven belofte, album wel/niet hetzelfde, na dit nummer, shuffle). Zonder
de fix faalt het albumgeval — 420 servertests (1 bewust overgeslagen), 216
clienttests.

## R02 — Navigatie, zoekbalk en thema (verbeterplan 2, sprint R02)

**Eén set kleuren voor drie thema's** (`client/src/index.css`, `tailwind.config.js`)

- Licht thema was zes overschrijfregels diep en daardoor half af: alles wat
  niet in die zes regels stond bleef donker. Nu is elke kleur een CSS-variabele
  en verwijst Tailwind daarnaar, dus dezelfde klasse levert per thema de juiste
  waarde. De klassennamen in de componenten zijn niet veranderd.
- De grijstrap en "wit" zijn in licht thema omgekeerd, want `text-gray-500`
  betekent hier "secundaire tekst": die hoort donkerder te worden op een witte
  pagina, niet lichter. Ook de rood- en groentinten van meldingen kantelen mee,
  zodat een waarschuwing in licht thema een lichte tint met donkere letters is.
- Letters op de accentkleur kantelen juist níét: `text-on-accent`, plus één
  regel die elke `bg-accent`-knop een accentveilige tekstkleur geeft.

**Een zijbalk met groepen, en tabs op de telefoon** (`components/Layout.tsx`)

- Veertien gelijke links in één rij zeiden niets over wat bij elkaar hoort.
  De zijbalk groepeert nu Bibliotheek, Verzamelingen en Ontdekken; op de
  telefoon staan Home, Zoeken, Albums en Wachtrij als tabs binnen duimbereik
  en opent "Meer" de rest als sheet.

**Zoeken vanaf elke pagina** (`components/SearchBar.tsx`)

- De balk staat in de kop, en `/` zet de cursor erin. De suggesties komen
  alleen uit de bibliotheek, zodat ze verschijnen terwijl je typt; Enter opent
  de zoekpagina met de streamingbronnen en de filters. Een tracksuggestie
  springt naar zijn album in plaats van te gaan spelen.

**Instellingen: een sectie per bestand** (`pages/settings/`)

- 1412 regels en één lange scroll werden elf bestanden achter tabbladen. De
  secties zelf zijn ongewijzigd: de code is per regelbereik verhuisd, niet
  overgetypt. Elke sectie laadt nu zijn eigen gegevens, `?tab=` maakt een
  sectie deelbaar, en een niet-beheerder ziet de beheersecties niet, ook niet
  via het adres.

**Bouwstenen** (`components/ui/`)

- `Button` en `Chip` naast de `Menu` uit R01, meteen in gebruik bij de
  zoekfilters en de album- en artiestknoppen.

Tests: 213 clienttests, 23 nieuw voor de navigatie, de zoekbalk en de
instellingentabs. Lint, typecheck en build groen.

## R01 — Speelacties, seek en de speler (verbeterplan 2, sprint R01)

**Speel hierna en zet in wachtrij, zonder de wachtrij te verliezen**
(`server/src/services/playback.ts`, `server/src/routes/playback.ts`)

- `POST /playback/queue/add` neemt één `track` of een hele lijst `tracks`, en
  `position: 'next' | 'end'`. "Next" landt direct achter wat speelt; wat
  speelt blijft spelen. Twee keer "speel hierna" zet het nieuwste vooraan,
  zoals je het bedoelt als je het twee keer zegt.
- **Een belofte die ook onder shuffle geldt.** De test bracht aan het licht
  dat "speel hierna" met shuffle aan niet hierna speelde: de server koos dan
  een willekeurig volgend nummer. Ingevoegde items gaan nu voor, ook onder
  shuffle en repeat-one, en `peekNext` geeft ze door aan de gapless-overdracht,
  zodat de speaker het nummer klaarzet dat daarna ook echt komt.
- "Speel hierna" wordt niet geweigerd op een verouderde revisie: de plek is
  relatief aan wat nu speelt, en dat weet alleen de server.

**Seek op speakers** (`server/src/devices/*.ts`, `POST /playback/seek`)

- DLNA en Sonos springen met AVTransport `Seek` (`REL_TIME`), Volumio met
  `cmd=seek`. Een uitgang die zelf zegt dat hij het niet kan krijgt 409
  `SeekUnsupported`; een die weigert 502 `SeekFailed`, en dat wordt onthouden.
  Een SOAP-fault telt als weigering, anders sprong de balk naar een positie
  waar de speaker nooit heen ging.
- De eigen klok van de server (voor renderers die geen positie melden) wordt
  bij elke sprong herijkt. Zonder dat dacht de sessie na een sprong terug dat
  het nummer bijna af was, en schakelde ze door.

**Eén menu op elke rij** (`client/src/components/PlayActions.tsx`, `ui/Menu.tsx`)

- Speel nu, Speel hierna, Zet in wachtrij, Speel vanaf hier, Voeg toe aan
  playlist en het hart, op tracks, albums en artiesten: zoeken, album,
  playlist, favorieten, geschiedenis, slimme playlists en de kaartrasters.
  Klikken op een rij doet wat het altijd deed.
- "Speel nu" gooit de wachtrij niet weg: het nummer komt achter het huidige
  en de wachtrij gaat erheen.
- Het menu staat in een portal, zodat tabellen en de scrollende wachtrij het
  niet afknippen, en houdt klikken en toetsen weg van de rij eronder en van
  de globale sneltoetsen (spatie = afspelen/pauzeren).
- Rechtsklik opent het; in toetsenbordlijsten ook de contextmenutoets en
  Shift+F10. Op een telefoon is het een sheet van onderen en is de ⋯-knop
  altijd zichtbaar. Geen long-press: op iOS opent dat het linkvoorbeeld.
- Streamingtracks krijgen geen hart: een favoriet is een bibliotheekitem.
  In een playlist mogen ze wel, met hun momentopname (V12.1); Spotify niet,
  dat speelt via zijn eigen speler. Albums en artiesten gaan naar de
  wachtrij zonder ontbrekende bestanden en zonder bestandspaden.
- De oude `AddToPlaylist`-knop is opgegaan in het menu, inclusief de
  V12.1-regel voor externe nummers.
- Nieuw: `GET /library/artists/:id/tracks`; "speel artiest" is één verzoek.

**De speler** (`client/src/components/NowPlayingFull.tsx`, `NowPlayingBar.tsx`, `player/*`)

- Volledig scherm: hart, lyrics, kamerkiezer en een audiopad-indicator die de
  minst zekere stap volgt en naar de details linkt.
- Eén gedeelde seekbalk. Op een uitgang zonder Seek, of bij Spotify, is hij
  voortgang met de reden erbij. Op een speaker beweegt hij direct, stuurt het
  commando pas als het drukken stopt, en springt terug als de speaker weigert.
- Balk: hart en een lyricsknop die het volledige scherm op de lyrics opent
  (desktop; op de telefoon staat het in het volledige scherm).
- Wachtrij: "Bewaar als playlist", in één verzoek, in volgorde en in één
  transactie. Qobuz- en radio-items gaan mee met hun momentopname (V12.1);
  wat niet kan, zoals Spotify, wordt genoemd in plaats van stil weggelaten.

**Onderhoud:** twee servertests kregen een realistisch tijdsbudget met de reden
erbij: de sessietests rekenen met echte bcrypt-kosten 12, en de importtest laadt
alle modules koud en draait elke migratie. Beide meten iets anders dan snelheid.

## R00 — Directe reparaties (verbeterplan 2, sprint R00)

Eerste sprint uit [VERBETERPLAN_ROON.md](VERBETERPLAN_ROON.md): de afwijkingen
die de analyse vond en die geen ontwerp vragen.

**Het volgende nummer wordt nu echt voorbereid** (`client/src/context/AudioContext.tsx`,
`client/src/utils/queue.ts`)

- V11.2 bouwde `preloadNext()` en de overname in `play()`, maar niets riep
  `preloadNext` aan. Elke grens in de browser haalde het bestand dus alsnog op
  het moment dat de muziek door moest; het transitielog meldde altijd
  `reloaded`. De voorbereiding start nu dertig seconden voor het einde, op de
  lus die er al was.
- Voorwaarden, elk met een reden: de browser is de uitgang (een speaker krijgt
  zijn volgende track van de server), crossfade staat uit (crossfade maakt zijn
  eigen element en zou het voorbereide weggooien), en het volgende nummer is
  lokaal (een Qobuz-URL is per keer ondertekend en zou bij de grens verlopen
  zijn). Welk nummer volgt komt uit `peekNextIndex` — dezelfde regel als
  `PlaybackService.peekNext` op de server, dus onder shuffle wordt er niets
  voorbereid, want dan is er geen vast antwoord.

**Het gekozen thema geldt overal** (`client/src/utils/theme.ts`, `client/src/main.tsx`)

- `data-theme` werd alleen in de Settings-pagina gezet. Wie de app opende op een
  andere pagina zag donker, ongeacht zijn keuze. Het thema wordt nu vóór de
  eerste render toegepast; zonder opgeslagen keuze volgt de app
  `prefers-color-scheme`. Settings verandert het alleen nog.
- Geen inline script in `index.html`: de CSP staat geen inline scripts toe en
  die policy blijft zoals ze is.

**Kamers zijn te beheren vanuit de app** (`client/src/components/ZonesSection.tsx`)

- V10 leverde de zone-endpoints en de kamerkiezer in de speler, maar geen manier
  om een kamer te maken — dat vroeg `curl`. Settings → Rooms (admin) maakt,
  hernoemt en verwijdert er een. De apparaatkiezer toont alleen uitgangen die
  geen kamer heeft geclaimd; is een kamer elders aangemaakt, dan komt de 409 van
  de server als tekst in beeld. De standaardkamer biedt geen verwijderknop.

**Discnummers** (`client/src/pages/AlbumPage.tsx`)

- De scanner leest `disc_number` sinds sprint 9, maar de albumpagina toonde het
  nooit: op een dubbelalbum leken twee "track 1"-regels duplicaten. Er staat nu
  een kopje per disc, alleen bij meer dan één disc.

**De service worker registreert niet meer tijdens ontwikkeling** (`client/src/sw/register.ts`)

- Gevonden tijdens de browsercontrole van het thema: een worker uit een eerdere
  sessie bediende de pagina met een gecachte shell, waardoor de nieuwe code er
  niet leek te staan. In productie is die cache het doel, onder `vite dev` is
  het een valkuil. De registratie slaat `import.meta.env.DEV` over en ruimt een
  achtergebleven worker op. `vite preview` is geen DEV, dus de updateflow van
  V08.1 blijft te testen.

**Onderhoud**

- De scannertest "unreadable subdirectory" draait alleen waar het proces een map
  echt onleesbaar kan maken: Windows negeert die rechten en root overal, dus
  daar verwachtte de test een fout die niet gebeurde.
- `spotify-stub.ts` en `tidal-stub.ts` zijn weg; het register laadde ze niet.
  Hun interfacetest is niet weggegooid maar op de echte Tidal- en
  Spotify-provider gericht — strengere dekking dan ervoor.

Tests: 326 servertests (1 overgeslagen met reden) en 146 clienttests, 28 nieuw:
`utils/queue`, `utils/theme`, `sw/register`, `ZonesSection`, discnummers en de
voorbereiding van het volgende nummer. Lint, typecheck en build groen.

## E01 — Sleeptimer en stoppen na een album (backlog §7)

**De timer draait op de server** (`server/src/services/sleep-timer.ts`)

- Het hele punt van een sleeptimer is wat er gebeurt als niemand kijkt: je valt
  in slaap, de tablet gaat op slot. De timer staat daarom per zone op de
  server, naast de sessie die de speaker aanstuurt — niet in een browsertab die
  allang slaapt voordat de tijd om is.
- Vier manieren om "stop" te zeggen: **over N minuten**, **na dit nummer**,
  **na dit album** en **na de wachtrij**. Die laatste is de enige die ook iets
  betekent met repeat aan, want een herhalende wachtrij raakt nooit op.
- "Na dit nummer" wint van repeat één — dat zou anders eeuwig doorgaan. Staat
  shuffle aan bij "na dit album", dan zegt de API er meteen bij dat het
  volgende nummer zelden van hetzelfde album is en het dus meestal na dit
  nummer stopt. Beter nu dan om twee uur 's nachts.
- Bij een grens waar de muziek stopt wordt **niets vooruit doorgegeven** aan de
  speler (V11.3): een renderer die het volgende nummer al heeft, start het
  anders alsnog.
- Timers overleven een herstart. Eén die afliep terwijl de server uit stond
  wordt **niet alsnog afgevuurd**: de muziek stopte toen de server stopte, dus
  hij wordt weggegooid en dat staat in het log. Schemaversie 12.
- Afvuren betekent stoppen — niet pauzeren, de wachtrij wissen of het volume
  veranderen, dus morgenochtend speel je verder waar je was. Er is geen
  uitfade: de server geeft renderers een URL en bepaalt hun volume niet, dus
  dat zou een belofte zijn die hij niet kan waarmaken.

**Bediening** (`GET`/`POST`/`DELETE /api/playback/sleep`, `client/src/components/SleepTimerMenu.tsx`)

- Per kamer, net als al het andere afspelen (`X-Zone-Id`). De timer staat in de
  playback-snapshot en er is een socketevent, zodat elk tabblad hem ziet en kan
  annuleren — ook het tabblad dat hem niet heeft gezet.
- In het volledige nowplaying-scherm staat een maantje met presets (15/30/45/60/90
  minuten), "na dit nummer", "na dit album", "na de wachtrij", een aftelling en
  annuleren. De aftelling is cosmetisch; de server beslist.

Tests: `sleep-timer.test.ts` (aflopen, per kamer, annuleren, herstart met een
verlopen timer, de vier grenzen, geen overdracht vooraf, de HTTP-contracten) en
`sleep-timer-menu.test.tsx` — 378 servertests, 128 clienttests.

## V12.4 — Een ontdekmix bewaren (verbeterplan sprint 12)

**Een mix wordt pas iets als je hem kunt bewaren** (`server/src/routes/recommendations.ts`)

- Een mix wordt per verzoek opgebouwd en is bij de volgende keer laden weg.
  `POST /api/recommendations/mix/save` maakt er een gewone playlist van: van
  deze gebruiker, met een snapshot per item (V12.1), af te spelen en te
  bewerken als elke andere. De client stuurt de nummers die de luisteraar op
  het scherm ziet; zonder die lijst wordt een verse mix gegenereerd en bewaard.
- Een nummer dat tussen genereren en bewaren uit de bibliotheek verdween wordt
  overgeslagen en geteld, niet stilzwijgend meegenomen — en een mix zonder
  afspeelbare nummers levert 409 in plaats van een lege playlist.
- De Discover-pagina heeft er een knop voor, met een link naar het resultaat.

Tests: `discovery-mix.test.ts` — bewaren en afspelen, een bewaarde mix bij
bronuitval (ontbrekend bestand én een Qobuz-nummer zonder verbinding: beide
blijven staan met hun reden), profielscheiding (de mix van de één staat niet in
de bibliotheek van de ander en een geraden id geeft 404) en de weigering om
niets te bewaren — 365 servertests, 125 clienttests.

## V12.3 — Shuffle als ronde (verbeterplan sprint 12)

**Niet meer trekken met teruglegging** (`server/src/services/shuffle.ts`)

- Shuffle koos bij elk trackeinde een willekeurige positie in de wachtrij. Bij
  tien nummers betekent dat gerust drie keer hetzelfde nummer voordat de vierde
  aan de beurt is. Er is nu een **ronde**: elke wachtrijpositie komt precies
  één keer aan bod, in willekeurige volgorde. Pas als de ronde leeg is herhaalt
  er iets — en alleen als repeat aan staat. Met repeat uit ís de ronde de
  wachtrij: als alles één keer geklonken heeft, stopt het afspelen.
- Binnen een ronde gaat **minder recent gehoord** voor: wat je in de laatste
  maand niet (of nooit) hoorde wordt vóór de rest getrokken, allebei geschud.
  Geen strikte sortering — dat zou shuffle voorspelbaar maken.
- Wat niet kan spelen komt niet in de ronde: een lokaal bestand dat als
  `missing` staat en een dienst die niet verbonden is. Ze blijven in de
  wachtrij en zijn met de hand te starten; de ronde kiest ze alleen niet.
- Een wachtrijbewerking gooit de geplande volgorde weg maar niet het
  geheugen: wat al geklonken heeft blijft buiten de ronde tot die afloopt.

Tests: `shuffle-round.test.ts` (elke positie één keer, stoppen aan het eind van
de ronde, nieuwe ronde bij repeat zonder twee keer hetzelfde achter elkaar,
wachtrijbewerking, ontbrekend bestand) — 359 servertests.

## V12.2 — Aanbevelingen die zeggen waar ze vandaan komen (verbeterplan sprint 12)

**Een naam is geen identiteit** (`server/src/services/recommendations.ts`)

- Een aanbeveling werd gekoppeld aan de bibliotheek op titel + artiest in
  kleine letters. Dat is genoeg om een album te openen, maar niet om iets te
  starten: "Adagio" van "The Orchestra" bestaat honderd keer. Een match is nu
  **zeker** (titel en artiest komen overeen, los van hoofdletters, accenten en
  leestekens) of **waarschijnlijk** (ze komen pas overeen nadat een uitgaveterm
  als "- 2011 Remaster" of "(Live)" wegvalt). Alleen een zekere match krijgt een
  afspeelknop; een waarschijnlijke wordt getoond met de reden waarom hij niet
  automatisch start.
- Een bestand dat als `missing` staat is nooit afspeelbaar, ook niet bij een
  zekere match — dat staat er dan bij.

**Elke aanbeveling draagt zijn basis**

- Elk item krijgt één zin: waar het vandaan komt en waarom het er staat
  ("ListenBrainz maakte 'Weekly Jams' van wat je gescrobbeld hebt", "je hebt
  Known Artist 4 keer gespeeld in het laatste half jaar"). De Discover-pagina
  toont die zin onder het item, en per lijst waar de lijst zelf op gebouwd is.

**Een mix zonder externe account** (`server/src/routes/recommendations.ts`)

- `GET /api/recommendations/mix` bouwt een mix uit de eigen bibliotheek en de
  eigen luistergeschiedenis: artiesten van het laatste half jaar, aangevuld met
  favorieten en met de bibliotheek. Wat in de laatste maand gespeeld is valt af
  (een "ontdekking" die gisteren nog aanstond is er geen), net als bestanden die
  ontbreken. Er gaat niets naar buiten en er is geen ListenBrainz-account nodig.
- `GET`/`PATCH /api/recommendations/settings` zetten de persoonlijke basis aan
  of uit. Uit betekent uit: er wordt dan niets uit de geschiedenis gelezen en de
  mix zegt zelf dat hij een willekeurige greep uit de bibliotheek is. De
  voorkeur staat per account in de nieuwe tabel `user_preferences`
  (schemaversie 11), dus twee mensen op één server sturen elkaars mix niet.

Tests: `recommendations.test.ts` (zeker/waarschijnlijk/geen match, ontbrekend
bestand, mix uit geschiedenis, basis uitgezet, profielscheiding) en
`discover-page.test.tsx` — 352 servertests, 124 clienttests.

## V12.1 — Gemengde playlists (verbeterplan sprint 12)

**Een playlistitem is niet langer een verwijzing naar een lokaal bestand**
(`server/src/db/index.ts`, `server/src/services/playlist-items.ts`)

- `playlist_tracks.track_id` was een foreign key naar de lokale `tracks`-tabel.
  Daardoor kon een Qobuz-nummer er domweg niet in (de insert werd geweigerd) en
  verdween een lokaal bestand dat de bibliotheek verliet stilletjes uit de
  lijst. De tabel wordt eenmalig herbouwd — elke rij, zijn id, positie en tijd
  blijven — en krijgt een **stabiele bronreferentie** (`track_id` + `source`),
  een eigen `item_id` per positie en een **metadata-snapshot** (titel, artiest,
  album, duur). Schemaversie 10.
- Wat er nadrukkelijk **niet** in staat is een stream-URL: die van Qobuz is
  ondertekend en verloopt binnen het uur, en een lokale stream draagt een
  token. Een playlist vraagt zo'n URL pas op het moment van afspelen op, dus na
  een herstart is de lijst identiek en werkt hij nog steeds.
- Beschikbaarheid wordt per keer bepaald, nooit opgeslagen: de bibliotheek
  wordt herscand en een dienst logt in en uit, dus het antwoord van gisteren
  bewijst niets over vandaag.

**Items die nu niet kunnen spelen blijven staan** (`server/src/routes/playlists.ts`)

- `GET /api/playlists/:id/tracks` laat niets meer weg. Een bestand dat de
  scanner niet vindt is `missing`, een nummer dat de bibliotheek verliet of een
  dienst die niet verbonden is `unavailable` — elk met de snapshot en één zin
  waarom. De UI toont ze grijs met die reden, slaat ze over bij "Play All" en
  start ze niet als je erop klikt.
- Toevoegen kan met elke bron: een lokaal id wordt door de server zelf uit de
  bibliotheek gelezen, een extern id (`qobuz:…`, `radio:…`) moet titel en
  artiest meesturen — anders 400, want een item zonder naam is een id dat
  niemand kan lezen. Spotify blijft erbuiten: dat speelt via zijn eigen speler,
  niet via een stream-URL.
- Elk item heeft een eigen id, dus twee keer hetzelfde nummer in één playlist
  zijn twee items: verwijderen en verslepen pakken precies de juiste. Oudere
  clients die `trackIds` sturen blijven werken.

**M3U-export benoemt zijn beperking**

- Een M3U-regel is een pad of een vaste URL, en dat is precies wat een extern
  item niet heeft. Lokale items exporteren zoals altijd; alle andere komen als
  commentaarregel in het bestand te staan met de reden, en de respons telt ze
  in `X-Playlist-Export-Skipped`. De beperking staat in het bestand zelf, want
  dat is wat de server verlaat. Import van lokale paden werkt ongewijzigd en
  legt nu ook meteen de snapshot vast.

Tests: `mixed-playlists.test.ts` (gemengde lijst, snapshot zonder URL, herstart
identiek, ontbrekende bron, item-ids, herordenen, export/import), de herbouw in
`legacy-db-migration.test.ts` en `playlist-mixed.test.tsx` — 343 servertests,
121 clienttests.

## V11 — Trackovergangen en een eerlijk audiopad (verbeterplan sprint 11)

**Wat een uitgang echt kan** (`server/src/services/output-capabilities.ts`)

- Elk apparaat wordt gevraagd wat het kan: DLNA en Sonos publiceren hun
  actielijst (`SetNextAVTransportURI`, `Seek`) en de formaten die ze accepteren
  (`GetProtocolInfo`). Wat een apparaat niet zegt blijft **unknown** — stilte is
  geen "nee", en er wordt niets afgeleid uit een merknaam.
- `GET /api/playback/outputs` toont het per uitgang, met de beperkingen in
  gewone zinnen.

**De volgende track vooraf doorgeven** (`server/src/services/server-player.ts`)

- Zodra een nummer speelt krijgt het apparaat het volgende alvast: het start
  dat zelf, zonder rondje langs de NAS aan het eind. Dat is wat een overgang
  naadloos kan maken.
- Als de speler het overneemt, **dispatcht de server niet opnieuw** — dat zou
  de track herstarten (de "dubbele dispatch" die de acceptatie verbiedt). De
  monitor herkent het aan een positie die terugvalt naar het begin terwijl het
  apparaat blijft spelen, en vertrouwt dat alleen als er echt iets klaargezet
  was; terugspoelen naar 0:00 verandert dus niets.
- Een speler die de overdracht weigert wordt onthouden als "kan dit niet" en
  krijgt voortaan de gewone dispatch aan het einde van het nummer. In shuffle
  wordt niets vooraf beloofd: er is geen vaste volgende track.

**Browser: de voorbereide track wordt nu echt overgenomen** (`client/src/hooks/useAudio.ts`)

- `preloadNext()` bereidde het volgende element voor, waarna `play()` het
  weggooide door een nieuwe `src` te zetten. De voorbereide buffer wordt nu
  overgenomen als hij bij die url hoort en speelklaar is; de listeners hangen
  er al aan, zodat voortgang en einde blijven werken.

**Overgangen en het audiopad** (`server/src/services/transitions.ts`, `audio-path.ts`)

- Elke grens wordt gelogd met hoe hij tot stand kwam. **Waargenomen** en
  **gemeten** getallen staan in aparte kolommen: wat de server ziet heeft de
  resolutie van een poll (seconden) of van een browsertab die zijn eigen
  wissel klokt, en dat kan nooit "gapless" bewijzen. Alleen een echte meting
  (opname van de uitgang, admin) kan dat, en die legt vast hóé er gemeten is.
- "Gapless geverifieerd" verschijnt pas na minstens drie gemeten grenzen, en
  de **slechtste** telt: één hoorbare pauze in twintig overgangen betekent niet
  naadloos.
- Settings toont het audiopad: bron, transport, renderer en uitgang, elk met
  hoe zeker de server ervan is. Bron-FLAC is nadrukkelijk geen bewijs van een
  bit-perfecte uitgang; wat er ín het apparaat gebeurt staat als onbekend.

Schemaversie 9 (`transition_log`). Tests: `output-capabilities.test.ts`,
`gapless-handover.test.ts` (overname zonder dubbele dispatch, weigering,
shuffle, terugspoelen), `transitions.test.ts` en een clienttest voor het
audiopad — 328 servertests, 118 clienttests.

## V10 — Elke kamer zijn eigen wachtrij (verbeterplan sprint 10)

**Zones** (`server/src/services/zones.ts`, `server/src/db/index.ts`)

- Een zone is een kamer: eigen wachtrij, eigen transport, eigen volume,
  gekoppeld aan precies één uitvoerapparaat. `zones.device_id` is UNIQUE, dus
  twee kamers kunnen nooit dezelfde speaker claimen.
- `playback_state` was één rij voor het hele huis (`id INTEGER PRIMARY KEY
DEFAULT 1`) en wordt eenmalig herbouwd met `zone_id` als sleutel;
  `queue_items` krijgt er een `zone_id` bij. De bestaande sessie blijft
  bestaan: hij wordt de zone van het apparaat waarop hij speelde, inclusief
  wachtrij, positie en volume. Schemaversie 8.
- Het zoneregister houdt één `PlaybackService` per kamer; de browserzone
  behoudt de instantie die de rest van de server al gebruikt.

**Dispatch, monitor en events per kamer**

- De server-player houdt per zone bij welk apparaat hij aanstuurt, met een
  eigen dispatch-volgnummer en skipteller: een storing in de keuken raakt de
  woonkamer niet.
- Apparaatstatus gaat naar de zone die het apparaat bezit — nooit naar "de"
  sessie — en na een herstart verzoent elke kamer zijn eigen speaker.
- Socket-events dragen hun `zoneId`; bij verbinden krijgt een client een
  snapshot per kamer plus de lijst met kamers, en de client past alleen toe
  wat bij de gekozen kamer hoort.

**API en UI**

- `GET /api/playback/zones` toont elke kamer met wat er speelt;
  `POST`/`PATCH`/`DELETE /api/playback/zones` (admin) maken, hernoemen en
  verwijderen er een. De browserzone kan niet weg — daar landt een client
  zonder kamer.
- Elk playbackverzoek draagt `X-Zone-Id`; een onbekende zone geeft 404 in
  plaats van stilletjes een andere kamer te bedienen.
- De apparaatkiezer is de kamerkiezer geworden: hij toont de kamernaam en wat
  daar speelt (`Keuken · playing 7/11 · Minneapolis`).

Tests: `zones.test.ts` (eigen wachtrij per kamer, pause/next/volume blijven
binnen de kamer, snapshot van de gevraagde kamer, één speaker per kamer,
hernoemen/verwijderen met rechten) en een clienttest voor de kamerkiezer —
313 servertests, 116 clienttests.

## Bugfix — A speaker that reports nothing (NAS, 9 Sept 2026)

**The queue only moved when you pressed next**
(`server/src/services/playback.ts`, `server/src/services/device-monitor.ts`)

- DLNA and Sonos renderers may answer `NOT_IMPLEMENTED` for RelTime and
  `0:00:00` for TrackDuration — and one on this network does. The app then
  shows 0:00 / 0:00 and every rule that asked "is the position near the
  duration?" was blind, so the album never advanced on its own.
- The server now times the track itself: confirmed playing time for the
  current item, paused when the transport pauses. A stop after roughly a
  full track is the end of the track (the queue advances); a stop well
  before it is somebody pressing stop (the queue stays put).
- A renderer that never reports the stop either — it just keeps saying
  PLAYING — is handled too: while the device gives no position of its own
  and our clock passes the track's length by ten seconds, the queue moves
  on. A device that does report a position is never cut short this way.
- Unchanged polls used to be dropped to keep the socket quiet; they now
  reach the session (without emitting), because a silent renderer's status
  never changes and that is exactly when the queue would hang.
- The monitor keeps the best duration it has seen (a `0` no longer erases
  it) and reports the furthest position it saw on a stop instead of the
  0:00 the renderer resets to.

## V09 — Eén collectie, ieder zijn eigen luistergeschiedenis (verbeterplan sprint 9)

**Eigendom en migratie** (`server/src/db/index.ts`, `server/src/db/schema.ts`)

- `user_id` op playlists, smart_playlists, favorites, scrobble_config,
  scrobble_queue en listening_sessions, plus een `shared` vlag op beide
  playlisttabellen. Schemaversie 7.
- Bestaande rijen gaan naar de oudste admin; niets wordt verwijderd en de
  migratie is idempotent.
- `favorites` en `scrobble_config` worden eenmalig herbouwd: hun
  huishoudregels — `UNIQUE(item_type, item_id)` en `id INTEGER PRIMARY KEY
DEFAULT 1` — zitten in de CREATE TABLE, waar geen ALTER bij komt. Zonder
  die herbouw kon een tweede persoon hetzelfde album niet liken en botste een
  tweede scrobble-account op id 1. Rijen, ids en tijdstempels blijven.

**Toegang** (`server/src/utils/ownership.ts` en alle persoonlijke routes)

- Een read geeft nooit rijen van een ander terug, ook niet aan een admin.
- Een geraden ID antwoordt 404, nooit 403.
- Een playlist of slimme playlist kan gedeeld worden met het huishouden:
  zichtbaar voor iedereen, alleen te bewerken door de eigenaar.

**Scrobbling en ListenBrainz**

- `scrobble_config` is per persoon in plaats van één rij voor het huis; de
  wachtrij draagt de luisteraar mee en Last.fm/ListenBrainz koppelen is niet
  langer admin-only. De leeskant van ListenBrainz (stats, discover) leest het
  token van de aanvrager in plaats van dat van het eerste account.

**Account verwijderen**

- Privé data gaat mee; gedeelde playlists worden overgedragen aan de admin
  die verwijdert, zodat de keukenplaylist niet met het account verdwijnt.

Tests: `personal-privacy.test.ts` (favorieten, geschiedenis, statistieken,
playlists, delen, 404-in-plaats-van-403, accountverwijdering) en de
migratietest voor de herbouwde tabellen — 302 servertests, 114 clienttests.

## Bugfix — An album keeps playing (reported from the NAS, 9 Sept 2026)

**The queue stopped after one song on a speaker**
(`server/src/services/device-monitor.ts`, `server/src/services/playback.ts`)

- A renderer that finishes a track reports "stopped" with its counters back
  at 0:00/0:00, and the monitor's last stored sample can lag several seconds
  behind the real end (polls are 2 s apart and only kept when the position
  moves more than 3 s). The old end-detection asked for a position within
  two seconds of the duration, so it missed the end of most tracks: the
  session went to stopped and the album never advanced.
- The monitor now remembers how far a device actually got in the track it is
  playing and judges a stop by that: inside the end grace window (two poll
  intervals plus a margin) the track finished and the queue advances; earlier
  than that somebody pressed stop and the session stops, queue intact.
- That verdict travels as `setState({ ended: true })` instead of being
  re-derived from the position, so a renderer whose reported duration is a
  few seconds shorter than the library's no longer silently ends the album.
- A "stopped" from a device that has not started yet is ignored while the
  dispatch is still settling (15 s): a DLNA renderer answers STOPPED between
  "here is the url" and the first frame of audio, which used to stop the very
  track the NAS had just sent.

**Clicking a song in an album played only that song**
(`client/src/context/AudioContext.tsx`, album/playlist/favorites/smart pages)

- `playAlbum(tracks, startIndex)` queues the whole list from the clicked
  track, so the album continues after it. Clicking a track used to replace
  the queue with that single song.

**The player bar on a phone** (`client/src/components/NowPlayingBar.tsx`)

- Track info takes the free width instead of a fixed 10 rem, with elapsed /
  total time on its own line and a hairline of progress along the top edge.
- The output-device picker is no longer desktop-only — sending music to a
  speaker from a phone is possible again — and the queue counter (`3/11`) sits
  in its own block instead of being clipped at the right edge.
- Bigger play button (44 px) and lighter secondary text; shuffle, repeat, the
  volume slider and the scrub bar stay on desktop, where there is room.

## V08 — Usable on a phone, honest when the network is not (verbeterplan sprint 8)

**Service worker and updates** (`client/sw/sw.template.js`, `client/vite.config.ts`)

- Build-time generated worker with a shell cache pinned to one build: no
  more old-HTML/new-assets white page after a release.
- Updates wait: "A new version of AudioServer is ready, reload now"; the
  new worker takes over only on that reload.
- Offline navigation gets the cached shell or `offline.html`; API and
  socket traffic is never intercepted; covers capped at 400 under a
  token-free key; only `audioserver-*` caches are deleted.
- Offline banner that says what still works (speakers driven by the NAS)
  and does not promise offline music.

**Guided first experience** (`client/src/components/GettingStarted.tsx`)

- Home shows library, streaming sources and output with real status and one
  next step each, including unreadable music folders and an unreachable
  speaker. Dismissable; returns while the library is empty.

**Accessibility and touch**

- Login fields labelled, error announced; hamburger labelled with
  `aria-expanded`; 44 px targets on navigation, queue and banners; focus
  rings. A refused `play()` promise becomes "press play to start" instead
  of a false playing state.

**Background, tokens, diagnostics**

- Back to the foreground: snapshot resync or reconnect; token renewed when
  under a week is left (`POST /api/auth/refresh`, sliding 30 days).
- `GET /api/health/diagnostics` (admin): versions, schema, counts, last
  scan, playback state, provider status, last 50 warnings, all redacted.
  `/api/health` carries `version` and `buildId`; Settings → About shows
  version, server/app/cached-shell build ids and "Copy diagnostics".
- Dockerfile passes `VCS_REF` into the client build and the running server.

**Tests**: service-worker template (precache, own caches only, API
passthrough, offline fallbacks, cover cap, SKIP_WAITING), banners, getting
started, login accessibility, autoplay rejection, jwt helper, session
refresh, diagnostics redaction (288 server, 113 client).

## V07 — Find the right version, know what can play (verbeterplan sprint 7)

**Edition-aware, Unicode-safe search merge** (`server/src/providers/registry.ts`)

- The comparison key keeps letters of every script; different non-Latin
  titles no longer collapse into one empty key.
- Results merge only when artist, base title, edition label (from the
  source or parsed from "(Live)", "[2011 Remaster]", "- Radio Edit") and
  duration (±10 s) agree. Studio, live and remastered versions stay separate.
- Every merged result carries `alternatives`: one entry per source with that
  source's own id, album id, version and quality. `availableOn` is kept.
- Qobuz and Tidal `version` fields are mapped.

**Playability, filters and source choice** (`server/src/services/search.ts`,
`client/src/pages/SearchPage.tsx`)

- Each track states `playability` (browser / server / external / playable /
  reason) from the playback resolver; missing local files say `missing-file`.
- `GET /api/providers/search` and `/api/library/search` accept `sources`,
  `quality=lossless|hires`, `format`. The search page has source chips, a
  quality filter, version and missing badges, and "▶ qobuz"-style buttons
  that play the same recording from another source with that source's id.

**Ranked local search and benchmark** (`server/src/services/local-search.ts`)

- Exact, then prefix, then contains, then other fields; NOCASE indexes on
  artist and album names; LIKE wildcards escaped; missing files sort last.
- `npm run bench:search` seeds 50 000 tracks and prints p50/p95/max. Result
  on the development container: p95 < 20 ms for every query class, so no
  FTS5 (decision recorded in the plan).

**Provider timeouts and partial results**

- Every source gets the same time budget (`SEARCH_PROVIDER_TIMEOUT_MS`,
  default 6000); the response lists `sources[]` with ok / timeout / error /
  unavailable, and the UI names an unreachable source above the results.

**Tests**: search keys (accents, scripts, title versions, edition keys),
dedup by edition and duration, local ranking and filters, playability,
option parsing, timeout/error/unavailable statuses, source selection with
alternative ids (284 server, 95 client).

## V06 — Library changes without losing user data (verbeterplan sprint 6)

**Source location vs identity** (`server/src/services/scanner.ts`, migration
`0005_library_identity`, schema v6)

- Tracks store `file_size`, `file_mtime`, a `fingerprint` (size, duration,
  tags) and the `scan_version` that processed them. Unchanged size + mtime
  skips the file; a `SCAN_VERSION` bump or "Full rescan"
  (`POST /api/library/scan?force=true`) re-reads everything once.

**Moves and missing files**

- A file at a new path is recognised as an existing track when exactly one
  row has the same fingerprint and its old file is gone: the row is
  relinked, playlists, favorites and history follow. Doubtful cases (two
  candidates, same title but a different recording) are never merged.
- A file that disappeared under a readable root is marked `missing`, not
  deleted. Unreadable roots or subdirectories never make music missing. A
  missing file that returns is recovered automatically.
- `GET /api/library/missing` lists missing tracks with strong/weak
  candidates; `POST /api/library/missing/:id/relink` and
  `POST /api/library/missing/purge` (admin) are the explicit actions.
  Streaming a missing track answers 404 `TrackMissing`; album pages dim it.
- An album folder that moved keeps its favorite when the heir is unambiguous.

**Scan runs**

- `scan_runs` records every scan (roots, failed roots and directories,
  counts, trigger, forced, timestamps, outcome); `GET /api/library/scan/runs`,
  `/scan/status` with last successful run and configured roots,
  `/api/health.lastScanAt` from real runs. Interrupted runs are closed as
  failed on startup. Settings shows library health with "Clean up missing".
- `WATCH_LIBRARY` is passed through `docker-compose.yml`; watcher scans are
  recorded with trigger `watcher`.

**Tests**

- Scanner: unreachable roots and unreadable subdirectories keep items;
  missing instead of deleted; purge; move keeps id and user data; doubtful
  matches; two identical candidates; relink; recovery; skip/force/version
  re-read; scan runs; fingerprint. Migration of an early-release database
  shape (no journal, no role, no identity columns, NULL history times).

## V05 — Listening history you can trust (verbeterplan sprint 5)

**Listening sessions** (`server/src/services/listening.ts`, migration
`0004_listening_sessions`, schema v5)

- One row per track start with a metadata snapshot (title, artist, album,
  local ids when known, duration, source), a UTC start time and the time
  actually heard. Provider tracks and files that later disappear keep their
  history: no foreign key to `tracks`.
- Listened time is confirmed playing time: device monitor samples for
  speakers the NAS drives, `POST /api/playback/progress` every 10 s from a
  browser that plays itself. Intervals are capped at 45 s, pauses stop the
  clock, seeks and skips add nothing, two controllers cannot double-count.
- A listen qualifies by Last.fm's rule (track > 30 s, at least half or four
  minutes heard). Failed plays and immediate skips never count.
- The old `play_history` table is copied once and kept read-only; rows whose
  time was never recorded stay `started_at = NULL` and are shown as
  "Time unknown", never given an invented time.

**Scrobbling**

- Exactly one submission per listen and service: `scrobble_queue.session_id`
  with a unique `(session_id, service)` index; the submission carries the
  start time. Retries, reconnects and a second controller cannot duplicate.
- Radio never scrobbles; Spotify only with `SCROBBLE_SPOTIFY=true` (Spotify
  scrobbles itself). A disabled service keeps its rows pending instead of
  burning retries; sent rows are pruned after 30 days.
- Sessions left open by a previous run are closed on startup with their
  accrued time; a qualifying one still gets its single scrobble.

**Timestamps**

- Every Drizzle timestamp column has a schema default now (`$defaultFn`):
  Drizzle wrote an explicit NULL for omitted columns, so favorites,
  playlists and history rows had no time.

**History and stats**

- `/api/history/tracks|recent|top-artists` read qualified sessions
  (`played_at` ISO-8601 or `null`, plus `listened_ms` and `source`).
- New `GET /api/history/stats?days=` and an "On this server" block on the
  stats page that works without ListenBrainz.
- `POST /api/history/played` (pre-V05 clients) is accepted and ignored.
- Client no longer records a play when play is pressed.

## Fix — async route errors no longer kill the server (9 Sept 2026)

Found while creating the admin account on the Synology: the request got an
empty reply (`502` behind the reverse proxy) and the container restarted,
with a fresh setup code each time. Root cause is structural, not the
setup screen: Express 4 does not await handlers, so a bare
`async (req, res) => {...}` that throws after its first `await` becomes an
unhandled promise rejection, and Node 15+ terminates the process on those.
64 handlers across the routers were written that way.

- Every async route handler is wrapped in `asyncHandler` (typed so
  `req.params` and validated bodies keep their types). A throw now reaches
  the error middleware: a logged `500` with request id and stack, server
  stays up.
- `process.on('unhandledRejection')` logs the stack and keeps running (the
  only rejections left come from background work: scanner, polls,
  providers). `uncaughtException` logs the stack and exits so the container
  supervisor restarts it with a visible reason in `docker logs`.
- Regression test `async-routes.test.ts`: a handler that throws after an
  await answers 500, and a source scan fails the build when a new bare async
  handler appears in `server/src/routes`.
- `DEPLOY_SYNOLOGY.md` §4: how to read a crash out of `docker logs`.

The exception itself, read from the container log afterwards:
`SqliteError: table users has no column named role`. The Synology database
predates roles, its `users` table has `id, username, password_hash,
created_at` only, and the initial migration's `CREATE TABLE IF NOT EXISTS`
leaves such a table as it is.

- Startup backfill `backfillUserRoles`: adds `users.role` (default `user`)
  when missing; if accounts already exist and none has a role, the oldest
  becomes admin so the installation stays administrable. Idempotent, covered
  by `legacy-users-table.test.ts`.
- `TRUST_PROXY` (default `loopback`): the same log showed express-rate-limit's
  `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR`, the Synology reverse proxy sets
  `X-Forwarded-For` and without `trust proxy` every visitor shares one
  rate-limit bucket. `loopback` trusts a proxy on the same host only;
  `false`, a hop count or an IP list are accepted too (`.env.example`,
  `docker-compose.yml`, `docs/synology-https.md`).

## V04 — The NAS plays local and Qobuz on its own (verbeterplan sprint 4)

**One resolver** (`server/src/services/playback-resolver.ts`,
`GET /api/playback/capabilities`)

- Per source: can the server hand it to a speaker, can a browser play it, is
  it an external player (Spotify Connect), does the url expire. Local →
  LAN url with a fresh `system` token and mime type; Qobuz → freshly signed
  CDN url; radio → station stream; Spotify → external player only; Tidal →
  no full playback.

**Server dispatch with status and policy**

- `dispatch()` resolves a fresh url on every attempt (an expired Qobuz url
  is replaced, not retried), sends with a 20 s timeout, at most two attempts,
  and reports `snapshot.dispatch` (`loading`/`playing`/`client`/`skipped`/
  `error`) through `playback:dispatch`; the app shows skips and errors.
- `PLAYBACK_UNPLAYABLE_POLICY=skip|stop`: skip (default) moves on, at most
  three in a row, then stops with a visible error. Spotify on a speaker is
  left to the connected controlling tab; with nobody connected it counts as
  unplayable.

**Ownership, restart, polling**

- Migration `0003_session_owner` (schema version 4): `owner_user_id`,
  `server_managed`. After a restart the server asks the speaker: still
  playing → keeps driving it; idle → session stopped with reason;
  `PLAYBACK_RESUME_ON_RESTART=true` re-sends the current item.
- Device monitor: no overlapping polls per device, 5 s status timeout; a
  pinned device that stays unreachable stops the session instead of leaving
  a fictitious "playing".

**Spotify**

- Playlist contents via `/playlists/{id}/items` (February 2026 change) with
  fallback to `/tracks`; typed `SpotifyProviderError` so routes answer 429
  (+ `Retry-After`), 403 (Premium / Development Mode) and 401 instead of 500.

## V03 — One playback session (verbeterplan sprint 3)

The queue now lives on the server for every output, including the browser;
tabs and phones mirror it. Reload the app once after this release (an old
page is told to).

**Item identity** (`docs/architecture.md`, "One playback session")

- Every queue position has a stable `itemId`; current position, remove,
  move, play-this-one, restart recovery and events use it. A → B → A → C
  plays four positions; a restart restores the second A as the second A.
  Migration `0002_queue_identity` (schema version 3) adds
  `queue_items.item_id`/`metadata` and `playback_state.queue_item_id`/
  `revision`; existing queues get ids on first load.

**Commands with revision and command id**

- `GET /api/playback/session` snapshot; `queue/set|add|remove|move|clear|play`,
  `next`, `previous` all answer with the snapshot. `expectedRevision` turns a
  stale edit into `409 StaleRevision` + fresh snapshot; `commandId` makes a
  retry apply once. Mutations require `X-Client-Id`; a page without it gets
  `426` and a "reload" message. Clear keeps the current track playing and
  drops the rest; stop stops now and keeps the queue.

**Snapshots and origin-bound events**

- `playback:snapshot` on socket connect and on `playback:sync`; queue/state/
  track-changed events carry `revision`, `origin` (tab + session or server)
  and `controllerClientId`. The client mirrors other tabs without starting
  audio, applies its own command responses, and only plays a server-side
  advance itself when it is the controlling tab and the track is a provider
  track the NAS cannot stream. Shuffle/repeat are session-wide now.
- The device monitor writes transport state only for the session's active
  device. `services/playback.ts` no longer imports Socket.IO (event sink is
  injected), so it loads in any import order.

## V02 — Setup, sessions and admin rights (verbeterplan sprint 2)

Everyone signs in again once after this release: tokens are now bound to
server-side sessions.

**Setup mode** (`docs/permissions.md`, `README.md`)

- With zero accounts the API answers 401 for everything except setup-status,
  login/logout/register, `/auth/me`, the health probes, the OpenAPI document
  and the CSP report sink. The old "first run lets everything through" bypass
  is gone, for HTTP and for Socket.IO.
- The first admin is created with a one-time setup code that the server
  prints to its log and writes to `setup-code.txt` next to the database
  (`SETUP_CODE` to choose it). `/register` does nothing else any more.

**Admin rights**

- `requireAdmin` on user management, token import, provider OAuth/login/
  logout, scrobbling connect/disconnect, library scans and bulk fetches,
  Librespot start/stop. `docs/permissions.md` lists the matrix; a test
  asserts every row. Settings hides those sections from regular users.

**Sessions**

- `sessions` table (migration `0001_sessions`, schema version 2). JWTs carry
  a session id and stop working when the session is revoked, expired or its
  user deleted. Logout, "sign out other devices", change password (admin:
  reset password, revoke sessions) are new routes; sockets of a revoked
  session are closed with `session:revoked`; stream tokens are session-bound
  (server-driven device playback uses a `system` token).
- Client: `AuthContext` decides signed-in state from `/auth/setup-status` +
  `/auth/me`; any 401 or a closed socket returns to the login screen; sign-out
  in the header; "Account & Sessions" in Settings.
- Login/register rate limits now count failed attempts only.

**Hardening**

- zod validation on provider OAuth/login, Librespot start and all auth routes.
- `Content-Security-Policy-Report-Only` with `POST /api/csp-report` logging
  violations; zero reports in the browser flow, Spotify SDK still to check.
- `GET /api/health` now needs a session; `/live` and `/ready` stay public.

## V01 — Release basis (verbeterplan sprint 1)

First sprint of [VERBETERPLAN_SPRINTS.md](VERBETERPLAN_SPRINTS.md): make every
change reproducible to test and safe to roll back before touching playback.

**Release gate**

- `.github/workflows/ci.yml`: clean `npm ci`, lint, typecheck, server + client
  tests and build on Node 22 (production) and Node 24; then the production
  image is built, started, probed on `/api/health/ready`, checked against its
  own `HEALTHCHECK` and stopped gracefully.
- `startup-smoke.test.ts` boots the real `server/src/index.ts` with a temp DB,
  no providers and no devices, and asserts a clean SIGTERM exit.

**Readiness vs. liveness**

- New `GET /api/health/ready`: 200 with the schema version when the DB is open
  and migrated, 503 otherwise. `GET /api/health` now answers 503 when
  degraded. Docker `HEALTHCHECK` uses the readiness probe.

**Backup, restore, rollback**

- `npm run db:backup|db:verify|db:restore --workspace=server`: consistent
  online SQLite snapshot (single file, no WAL side files), read-only verify
  (integrity, schema version, row counts), restore with dry run, safety copy
  and an in-use guard.
- `PRAGMA user_version` carries the schema version; an older build refuses a
  database migrated by a newer one, which is the compatibility check the
  rollback runbook relies on.
- `docs/backup-restore.md`: what to back up (DB + `.env`, because
  `JWT_SECRET` also encrypts provider tokens), scheduled backups, update and
  rollback procedure, restore on an empty installation.

**Dependencies** ([SECURITY_AUDIT.md](SECURITY_AUDIT.md))

- Production audit 19 → 2 packages: transport/parser chains via lockfile
  refresh, `qs` override, music-metadata 10 → 11 (ASF infinite loop),
  drizzle-orm 0.38 → 0.45.2, express 4.22.2, tsx 4.23. The remaining
  `node-ssdp → ip` finding is assessed as unreachable, with owner and review
  date.

## Sprint 6 — ListenBrainz, beyond scrobbling

AudioServer now _consumes_ ListenBrainz data, not just feeds it. Three slices,
each matching results back to the local library by name so owned items
deep-link and the rest open a unified search (local + Spotify + Qobuz).

**Listening stats** ([feff496](https://github.com/Kwaichang70/AudioServer/commit/feff496))

- New `/stats` page: top artists / albums / tracks per week / month / year /
  all-time from the ListenBrainz stats API (token reused from scrobble config,
  username resolved + cached via /validate-token).

**Discover** ([c039f6b](https://github.com/Kwaichang70/AudioServer/commit/c039f6b))

- New `/discover` page: the "Created for you" recommendation playlists (Weekly
  Jams / Exploration) and fresh releases from your artists. Also wired `?q=` on
  the search page so recommendation links actually run a search.

**Listeners also like** ([99174a0](https://github.com/Kwaichang70/AudioServer/commit/99174a0))

- Similar-artists pills on the artist page. ListenBrainz's own similar-artists
  API is MBID-based, so this uses Last.fm's name-based artist.getSimilar
  (LASTFM_API_KEY); hides itself when there's no key or no matches.

## Sprint 5 — Spotify everywhere + polish

**Spotify in the browser** ([b32592c](https://github.com/Kwaichang70/AudioServer/commit/b32592c), [d853f91](https://github.com/Kwaichang70/AudioServer/commit/d853f91))

- Web Playback SDK as a lazy in-tab Spotify Connect device ("AudioServer
  Web"). `player_state_changed` + a 1s poll drive progress / play-pause /
  auto-next. Needs Premium + HTTPS + a completed OAuth.

**OAuth, the long way** ([2eb7246](https://github.com/Kwaichang70/AudioServer/commit/2eb7246), [b0128e5](https://github.com/Kwaichang70/AudioServer/commit/b0128e5))

- Redirect URI uses the HTTPS origin verbatim (no more LAN-IP rewrite).
- Scopes trimmed to the Dev-Mode-allowed Web Playback SDK set — the
  library/playlist "browse" scopes make `/authorize` `server_error` outright
  since Spotify's March 2026 Dev-Mode changes. A legacy app stuck in a broken
  Dev-Mode state was replaced with a fresh one. See [synology-https.md](docs/synology-https.md).

**Multi-room Spotify** ([9593ab8](https://github.com/Kwaichang70/AudioServer/commit/9593ab8), [f7d9b09](https://github.com/Kwaichang70/AudioServer/commit/f7d9b09))

- Device picker lists real Spotify Connect devices (Sonos, CocktailAudio) as
  their own section; playing routes straight to them via `connectPlay` — no
  fuzzy name-matching, no librespot. Spotify's cloud streams to the speaker.
- External Connect playback polls Spotify's player state for a live transport
  UI and fail-safe auto-advance (single-track URIs would otherwise stop).

**Player fixes + bold icons** ([2482bd4](https://github.com/Kwaichang70/AudioServer/commit/2482bd4), [ce9c19a](https://github.com/Kwaichang70/AudioServer/commit/ce9c19a), [fcbfe3e](https://github.com/Kwaichang70/AudioServer/commit/fcbfe3e))

- Browser-Spotify volume set locally via the SDK (was spamming the Web API →
  429). Switching source stops the previous one (no more double audio /
  un-stoppable Spotify). Transport buttons are hand-rolled bold SVGs, not
  Unicode glyphs.

**OpenAPI** ([d71e74f](https://github.com/Kwaichang70/AudioServer/commit/d71e74f))

- Curated OpenAPI 3.1 spec at `GET /api/openapi.json` (public).

## Sprint 4 — performance polish

**Lazy + auto-load on list pages** ([e6fa0f1](https://github.com/Kwaichang70/AudioServer/commit/e6fa0f1), [6b094c5](https://github.com/Kwaichang70/AudioServer/commit/6b094c5))

- `useAutoLoadMore` hook: IntersectionObserver on a sentinel <div>; fires
  `loadMore` when within 400px of the viewport. AlbumsPage + ArtistsPage
  use it. The manual "Load More" button stays as keyboard/no-JS fallback.
- `loading="lazy"` + `decoding="async"` on every cover/track/artist `<img>`
  (HomePage, HistoryPage, SearchPage, FavoritesPage, AlbumCover, ArtistImage).
- No new dependencies; native browser API + a tiny hook.

**Multi-stage Dockerfile** ([1b9f4fa](https://github.com/Kwaichang70/AudioServer/commit/1b9f4fa))

- Builder stage: full toolchain (python3 + make + g++) + `npm ci` + workspace
  builds + `npm prune --omit=dev`.
- Runtime stage: `node:22-slim` + just `ffmpeg` and `curl`. Copies in the
  pruned `node_modules`, server source (`tsx` runs it on the fly), `shared/dist`,
  `client/dist`.
- `tsx` moved from server's devDependencies to dependencies (it's a real
  runtime dep — the CMD invokes `node --import tsx/esm`).
- Image size: ~1.5 GB → ~300 MB.

**Service worker cleanup** ([96e508d](https://github.com/Kwaichang70/AudioServer/commit/96e508d))

- Stop pre-caching `/`. The old SW cached the SPA shell on install; after
  every deploy Vite emitted new asset hashes and the cached HTML kept
  referencing the old chunk filenames → 404 → blank page.
- Cover-cache key normalised to drop `?t=<stream-token>`. The token refreshes
  hourly, so the previous key fragmented the cache infinitely.
- `CACHE_VERSION` bumped to `v2`. Activation deletes any caches that don't
  match the current name.

## Sprint 3 — Roon-feature parity slice 1

**Smart playlist editor in UI** ([510a786](https://github.com/Kwaichang70/AudioServer/commit/510a786))

- `<RuleEditor>` component reused by both the create-form (in the list page)
  and the new edit-form (in the detail page). Defensive `parseRules()` for
  malformed JSON in the DB.
- Backend already supported the rules schema and `api.updateSmartPlaylist` —
  this is purely UI work.

**ReplayGain** ([192cb46](https://github.com/Kwaichang70/AudioServer/commit/192cb46))

- Schema: `replay_gain_track`, `replay_gain_track_peak` on tracks;
  `replay_gain_album`, `replay_gain_album_peak` on albums. Idempotent
  ALTER TABLE migrations for existing DBs.
- Scanner reads `replaygain_track/album_gain/peak` from `music-metadata`.
- Player ([useAudio.ts](../client/src/hooks/useAudio.ts)): opt-in Web Audio
  chain (`createMediaElementSource → GainNode → destination`). Lazy-init
  the first time RG is requested. iOS Safari `AudioContext.resume()` on
  user gesture.
- Crossfade swapped to `linearRampToValueAtTime` when Web Audio is active.
- Same-origin only: cross-origin streams (Tidal, Spotify) bypass the chain
  ([2a52bb4](https://github.com/Kwaichang70/AudioServer/commit/2a52bb4)) — `MediaElementSource` outputs zeros without CORS-allow.
- Settings UI: mode (off/track/album) + preamp slider (-15…+15 dB), persisted
  in localStorage.

## Sprint 2 — stability

**Concrete bug fixes** ([e44d16b](https://github.com/Kwaichang70/AudioServer/commit/e44d16b))

- Crossfade trigger fix: per-track `WeakSet` guard replaces the
  shared-timer latch. The old guard could suppress the next track's
  crossfade if the timer was still running.
- Re-verified socket polling-fallback (was already correctly guarded).
- Providers API: re-verified that backend already returns
  `available`/`authenticated`/`configured` correctly.

**Progress lifted out of AudioContext** ([e44d16b](https://github.com/Kwaichang70/AudioServer/commit/e44d16b))

- `ProgressStore` + `useSyncExternalStore`. `timeupdate` fires ~4×/sec;
  previously every AudioContext consumer (album lists, cover art, queue)
  re-rendered at that rate. Now only `useProgress()` subscribers do.
- NowPlayingBar / NowPlayingFull / LyricsDisplay migrated.

**Error pipeline** ([e44d16b](https://github.com/Kwaichang70/AudioServer/commit/e44d16b))

- Server: global error middleware + 404 handler. `HttpError` class for
  structured throws; `asyncHandler` for promise propagation.
- Client: `ApiError` class + `onApiError()` pub/sub. Toast provider
  auto-toasts errors (except 401 — App.tsx handles re-auth on those).
- React `<ErrorBoundary>` around `<Layout>` with try-again / reload-page
  fallback UI.

**Integration tests** ([e44d16b](https://github.com/Kwaichang70/AudioServer/commit/e44d16b))

- supertest + tmpdir SQLite per suite.
- `auth-flow.test.ts` (11 tests) — full regression for the phase-1
  auth-bypass.
- `playlist-crud.test.ts` (12 tests) — playlist + queue CRUD + zod
  validation behaviour.
- `initDatabase()` accepts an optional path override for tests.

**Observability** ([e44d16b](https://github.com/Kwaichang70/AudioServer/commit/e44d16b))

- `/api/health` returns `db.status`, `library.lastScanAt`, structured
  providers (`configured`/`available`/`authenticated`), and flips to
  `degraded` if the DB is unreachable.
- `/api/health/live` as a lightweight liveness probe (no DB hit).

## Sprint 1 — security & quality foundation

**Critical auth fix** ([c0eb941](https://github.com/Kwaichang70/AudioServer/commit/c0eb941))

- `authMiddleware` existed but was never mounted. Every endpoint was open
  despite the JWT infra. Split into `attachUser` (always-on; parses token
  if present) and `requireAuth` (gates non-public paths).
- Followups: scoped to `/api/*` only ([0c0667f](https://github.com/Kwaichang70/AudioServer/commit/0c0667f)) — gating static assets too
  meant the SPA bundle returned 401 JSON for `/assets/*.js` requests.

**Signed stream tokens** ([c0eb941](https://github.com/Kwaichang70/AudioServer/commit/c0eb941))

- `<img>`/`<audio>` tags can't send Authorization headers. Added a
  session-scoped HMAC token (1h TTL) appended to cover/stream URLs as
  `?t=`. Minted via `GET /api/auth/stream-token`.

**Helmet + CORS** ([c0eb941](https://github.com/Kwaichang70/AudioServer/commit/c0eb941), [a4dd833](https://github.com/Kwaichang70/AudioServer/commit/a4dd833), [4da11cd](https://github.com/Kwaichang70/AudioServer/commit/4da11cd))

- Helmet for security headers.
- CORS scoped to `/api/*` (was global — broke static-asset serving).
- CORS callback returns `{ origin: false }` instead of throwing Error
  (avoids 500 on disallowed cross-origin requests).
- Same-origin requests always allowed even if the Origin host isn't in
  `ALLOWED_ORIGINS` (browsers send Origin for non-safe methods even
  same-origin).

**Range-request hardening** ([c0eb941](https://github.com/Kwaichang70/AudioServer/commit/c0eb941))

- `/api/library/tracks/:id/stream` now returns 416 on malformed or
  out-of-bounds ranges.

**zod environment validation** ([c0eb941](https://github.com/Kwaichang70/AudioServer/commit/c0eb941))

- `server/src/config.ts` rewritten to parse `process.env` through a zod
  schema. Fails fast in production if `JWT_SECRET` is missing or shorter
  than 32 chars. `fs.access` warns on inaccessible music paths.

**Input validation middleware** ([c0eb941](https://github.com/Kwaichang70/AudioServer/commit/c0eb941))

- `validate({ body, query, params })` middleware in `server/src/utils/validate.ts`.
- Applied to auth, playback, playlists, smart-playlists, scrobble routes.
  Inline parsing on `:id` routes to preserve Express's `RouteParameters`
  inference for `req.params`.

**Lint & CI tooling** ([c0eb941](https://github.com/Kwaichang70/AudioServer/commit/c0eb941))

- ESLint 9 flat config + Prettier + Husky pre-commit + lint-staged.
- Root `tsconfig.json` with project references.
- `.github/workflows/ci.yml`: install → lint → typecheck → tests → build.

**Client raw `fetch()` cleanup** ([96ec746](https://github.com/Kwaichang70/AudioServer/commit/96ec746))

- All `/api/*` calls go through `api.*` methods so the Bearer token is
  attached. SettingsPage + OAuthCallbackPage had several raw `fetch()`
  calls that 401'd once `requireAuth` was mounted.

## Deployment hotfixes (Synology-specific)

**Husky prepare resilient to missing .git** ([acd974c](https://github.com/Kwaichang70/AudioServer/commit/acd974c))

- Docker `COPY` doesn't bring `.git`; `husky` exited non-zero during
  `npm ci`, breaking the workspace symlink setup. `"prepare": "husky || true"`.

**Workspace resolution via paths + alias** ([2abf79a](https://github.com/Kwaichang70/AudioServer/commit/2abf79a))

- TS in the docker builder couldn't resolve `@audioserver/shared` via the
  hoisted symlink. Added `paths` in `client/tsconfig.json` and a Vite
  `resolve.alias` so the consumer points at `shared/src/index.ts` directly.

**Dockerfile: native build tools** ([fe8be92](https://github.com/Kwaichang70/AudioServer/commit/fe8be92))

- `better-sqlite3`'s prebuilt binary download occasionally times out from
  NAS networks; added python3 + make + g++ for the node-gyp source-build
  fallback.

## Initial review

The session began with an [ultraplan analysis](../C:/Users/DannydeLacombe/.claude/plans/linked-inventing-torvalds.md)
(see the project's plan file) that identified the four-phase roadmap above.
