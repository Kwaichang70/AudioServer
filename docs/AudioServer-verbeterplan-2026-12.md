# AudioServer – analyse en verbeterplan

24 december 2026 · Werkmap bij Git-commit `c244c63` · Vervolg op [november](verbeterplan-2026-11.md)

## Advies

Begin met zoeken en de bibliotheek. Wie een bron uitschakelt, moet erop kunnen vertrouwen dat de app die bron overslaat. Wie Lossless kiest, moet de passende versie kunnen vinden en meteen kunnen zien waar die afspeelbaar is. Pak daarna het herstel van de speler na een netwerkstoring aan. Meet op de Synology voordat je de zoektechniek of audioconversie verandert.

Behoud de bestaande provider- en apparaatinterfaces, SQLite, Focus en de centrale afspeellogica. De grootste winst zit hier in de samenwerking tussen bestaande onderdelen. De eerdere indexen voor scanpaden, de koppeling van de wachtrij aan de kamer en de back-upcommando’s zijn al aanwezig.

## Wat de code laat zien

De onderstaande scenario’s volgen uit de broncode. Gebruik ze als regressietests. Ze zijn nog niet op een telefoon of met fysieke speakers gereproduceerd. Alle bronpaden zijn relatief aan de projectmap.

### 1. Een lege bronselectie kan alle actieve bronnen raadplegen

In `client/src/pages/SearchPage.tsx` kun je de laatste bron uitzetten. Bij de volgende zoekopdracht laat `searchQuery` in `client/src/api/client.ts` (regel 314) een lege lijst weg. Zonder die parameter selecteert `server/src/providers/registry.ts` (regel 297) standaard alle actieve bronnen. Een zoekterm die je lokaal wilde houden kan zo bij externe diensten belanden.

**Aanpak** — Blokkeer zoeken bij nul bronnen in de gecombineerde modus. Toon “Kies minimaal één bron” in de taal van de interface. Gebruik dezelfde controle bij Enter, de zoekknop, een directe link en een moduswissel. Behoud de bestaande betekenis van een weggelaten parameter voor andere clients. Weiger expliciet lege of volledig ongeldige lijsten op de server na controle van bestaande API-clients.

**Afname** — Met nul bronnen gaat er geen verzoek uit. Met alleen lokaal wordt geen externe adapter aangeroepen. In de aparte lokale modus blijft zoeken werken, ook wanneer de gecombineerde selectie leeg is.

### 2. Het kwaliteitsfilter mist passende alternatieven

`server/src/providers/registry.ts` (regels 18–24, 183–196 en 341) voegt dezelfde uitvoering samen en geeft lokaal voorrang. Daarna toetst `unifiedSearch` in `server/src/services/search.ts` alleen de gekozen hoofdtrack aan het filter. Bij dezelfde artiest, titel, editie en duur kan een lokale mp3 daardoor ook het Qobuz-resultaat laten verdwijnen onder Lossless.

**Gereproduceerd op Node 24** — Een tijdelijke test met een geïsoleerde SQLite-database, de lokale mp3 Blue Moon en een gesimuleerde Qobuz-versie van dezelfde duur gaf met alleen Qobuz één lossless-treffer. Met lokaal én Qobuz bleef de lijst leeg. Neem dit scenario op als vaste regressietest.

**Aanpak** — Filter de afzonderlijke trackkandidaten vóór samenvoegen. Kies uit de passende kandidaten op bestaande bronprioriteit. Behoud de eigen ID en technische gegevens van elke versie. Maak duidelijk dat de huidige aanduiding voor Qobuz en Tidal op bronmogelijkheden berust. Toon de werkelijke uitvoerkwaliteit apart als die bekend is. Een kwaliteitsfilter garandeert geen lossless-uitvoer op de speaker.

**Afname** — Breid `server/src/__tests__/search-service.test.ts` uit met gesimuleerde providers. Wissel ook de aankomstvolgorde om.

| Zelfde opname                                  | Filter   | Verwacht                                                  |
| ---------------------------------------------- | -------- | --------------------------------------------------------- |
| Lokale mp3 en Qobuz                            | Geen     | Eén resultaat met lokaal voorop en de juiste Qobuz-ID     |
| Lokale mp3 en Qobuz                            | Lossless | Qobuz blijft zichtbaar volgens de huidige kwaliteitsregel |
| Lokale FLAC 16/44,1 en Qobuz 24/96             | Hi-Res   | Qobuz 24/96 blijft zichtbaar                              |
| Alleen onbekende bitdiepte en samplefrequentie | Hi-Res   | Geen onbevestigde Hi-Res-vermelding                       |
| Studio en live                                 | Geen     | Twee aparte uitvoeringen                                  |

### 3. De knop voor een andere bron belooft soms te veel

De hoofdtrack krijgt een afspeelcontrole. De alternatieve knoppen in `client/src/pages/SearchPage.tsx` (regels 423–438) roepen rechtstreeks `playTrack` aan. De hulpfunctie `alternativeTrack` wist de afspeelstatus en neemt onder meer het formaat van de hoofdtrack over. Zo kan Tidal als afspeeloptie verschijnen terwijl de app er alleen door de catalogus kan bladeren.

**Aanpak** — Laat de server per alternatief de mogelijkheden uit `playabilityFor` meegeven. Maak deze velden eerst optioneel in het gedeelde contract. Gebruik bij een bronwissel de technische gegevens van die bron en laat onbekende waarden leeg. Toon voor Tidal “Alleen bekijken” en voor Spotify de toepasselijke Connect-actie. Controleer bij het uitvoeren opnieuw wat de gekozen kamer ondersteunt.

**Afname** — Een lokale track met Tidal-alternatief biedt geen Tidal-afspeelopdracht. Qobuz gebruikt zijn eigen ID en formaat. Een onbeschikbare bron verandert de bestaande wachtrij niet.

### 4. Automatisch doorladen kan bij pagina één stoppen

In `client/src/hooks/useInfiniteLoad.ts` begint `hasMore` als waar. De eerste keer dat het effect loopt, ontbreekt het observatie-element omdat de pagina nog laadt. Bij meerdere pagina’s blijft `hasMore` waar. Het effect reageert alleen op die vlag en de marge. Het koppelt de observer daardoor mogelijk nooit aan het later verschenen element. Dit patroon staat in `AlbumsPage.tsx`, `ArtistsPage.tsx` en `TracksPage.tsx`. Handmatig laden blijft mogelijk.

**Aanpak** — Koppel de observer via een callback-ref aan het werkelijke element. Ruim de vorige observer op bij verwijderen, filterwissel en verlaten van de pagina. Behoud de bestaande bescherming tegen verouderde antwoorden en de handmatige knop.

**Afname** — Test met 121 items en vertraagde eerste respons. Simuleer een zichtbaar lijsteinde en controleer 50 → 100 → 121 unieke items. Herhaal na een Focus-wijziging, bij een fout op pagina twee en zonder IntersectionObserver. Voorkom herhaalde verzoeken bij een aanhoudende fout.

### 5. Zoekresultaten kunnen bij een oude selectie horen

Bron- en kwaliteitsknoppen wijzigen in `SearchPage.tsx` alleen de lokale selectie. De resultaten blijven staan. Een volledige verzoekfout zet de resultaten op null zonder herstelactie. Een gedeeltelijke providerstoring heeft al wel een melding. Bij een directe link wordt altijd in de gecombineerde modus gezocht, ook als de lokale knop nog geselecteerd is.

**Aanpak** — Bewaar de laatst uitgevoerde zoekopdracht inclusief filters. Markeer wijzigingen met “Filters toepassen” of voer ze direct uit. Kies voor de eerste versie expliciet toepassen om externe verzoeken te beperken. Laat een directe link de zichtbare modus en uitgevoerde zoekopdracht gelijkzetten. Onderscheid nul treffers, gedeeltelijke uitval en volledige fout met opnieuw proberen.

**Afname** — Bij een mislukte zoekactie kan de gebruiker dezelfde opdracht herhalen. Een laat antwoord overschrijft geen nieuw resultaat. Bij een storing van één provider blijven de andere resultaten bruikbaar.

## Uitvoering in vier sprints

De inschatting is in werkdagen voor één ontwikkelaar, inclusief regressietests. Hardware en toegang tot de NAS bepalen de doorlooptijd. Splits de wijzigingen per onderwerp zodat ze afzonderlijk teruggedraaid kunnen worden.

| Volgorde   | Werk                                                                           | Inspanning | Klaar wanneer                                                         |
| ---------- | ------------------------------------------------------------------------------ | ---------- | --------------------------------------------------------------------- |
| Vooraf     | Controleer de lokale CI-verwijdering en leg een reproduceerbare testbasis vast | 0,5–1 dag  | Schone checkout op Node 22 en 24 gecontroleerd, afwijkingen verklaard |
| 1 · Hoog   | Bronselectie, foutmeldingen en doorladen, punten 1, 4 en 5                     | 2–3 dagen  | Geen ongewenste provideroproep en alle 121 items bereikbaar           |
| 2 · Hoog   | Kwaliteitsfilter en afspeelmogelijkheden per versie, punten 2 en 3             | 2–4 dagen  | Testmatrix slaagt voor server en interface, inclusief bronwissel      |
| 3 · Middel | Herstel na uitval, praktijktest met kamers en Synology                         | 2–3 dagen  | Onderstaande praktijktests vastgelegd en R10-besluit bijgewerkt       |
| 4 · Middel | Prestatiemeting, herstelproef en beheer                                        | 1–2 dagen  | Meetrapport en aantoonbaar herstel op aparte installatie              |

**Totaal** — 7,5 tot 13 werkdagen. Eventuele grote optimalisaties na de metingen vallen buiten deze raming.

### Sprint 3 – speler en kamers

De client doet tien automatische verbindingspogingen en probeert opnieuw zodra het tabblad zichtbaar wordt. Zie `client/src/constants.ts` en `client/src/hooks/useSocket.ts`. Een tablet die altijd aanstaat krijgt die laatste gebeurtenis mogelijk nooit. Controleer eerst of de bediening na een lange NAS-herstart zelfstandig herstelt.

| Proef                                                                   | Voorgesteld acceptatiecriterium                                                                                   |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Houd de app zichtbaar en laat alle verbindingspogingen verlopen         | Binnen 30 seconden nadat de server bereikbaar is toont de app weer de actuele kamer en wachtrij, zonder verversen |
| Zet wifi uit en aan, wissel daarna snel van kamer                       | Geen status uit de vorige kamer, geen dubbele bediening en geen ongewenste hervatting                             |
| Test Sonos, DLNA en Volumio voor zover aanwezig met eigen testbestanden | Per apparaat zijn start, pauze, volgende track, overgang en herstel na onderbreking vastgelegd                    |
| Laat twee kamers tegelijk spelen tijdens een scan                       | Noteer haperingen, CPU, geheugen en scantijd tegenover dezelfde scan zonder weergave                              |

Bij een mislukte hersteltest eerst de socketstatus zichtbaar maken en een knop voor opnieuw verbinden toevoegen. Hervat pogingen met begrensde, oplopende wachttijd en reageer op het online-event. Stop bij afmelding of een ingetrokken sessie. Vraag na herstel één actuele momentopname op en stuur geen oude opdrachten opnieuw.

Gebruik het bestaande [R10-beslisdocument](r10-besluit.md) voor originele bestanden, conversie en volumenormalisatie. Vul meetwaarden per kamer in. De bestaande grens voor conversie is minder dan 6.000 ms CPU per audiominuut per kamer. Laat de huidige standaard staan tot de luisterproef en de meting zijn afgerond.

### Sprint 4 – Synology en beheer

1. **Zoeken en scannen.** Herhaal de [bestaande benchmarks](performance.md) met 50.000 testtracks in een geïsoleerde omgeving met genoeg vrije ruimte. Meet drie runs, zowel in rust als tijdens een scan. Noteer model, versies, schijf, p95 per zoekactie en scantijd. De historische 120 s voor de eerste scan en 11 s voor de herhaling komen uit een Linux-container. Gebruik ze alleen als referentie. Onderzoek bij p95 boven 300 ms eerst de traagste lokale SQL-query en het queryplan. Meet externe wachttijd afzonderlijk.
2. **Lange lijsten.** Meet na sprint 1 op de telefoon of tablet bij 50, 500 en 2.000 items. Leg geheugengebruik, lange taken en zichtbaar haperen vast. Voeg alleen bij reproduceerbare vertraging lijstvirtualisatie toe. Controleer daarna toetsenbordfocus en terugkeren naar dezelfde scrollpositie.
3. **Herstelproef.** Volg [backup-restore.md](backup-restore.md) met een apart datavolume. Maak en verifieer de back-up, herstel op een lege testinstallatie en vergelijk aantallen tracks, favorieten en afspeellijsten. Controleer ook een gebruikerslogin en de bewaarde kamerinstellingen. Noteer de hersteltijd. Houd de productiegegevens buiten de proef.
4. **Toegang en container.** Compose gebruikt standaard `MCP_ACCESS=any`. Dat zegt niets over de feitelijke bereikbaarheid van de NAS. Inventariseer welke clients toegang nodig hebben. Kies bij uitsluitend Jarvis en Grokbot via Tailscale de beperkte stand volgens [mcp.md](mcp.md). Controleer eerst of een externe connector nodig blijft. Test daarna op een aparte installatie een vaste gebruiker zonder rootrechten, met lezen op de muziekmap en schrijven op het datavolume. Controleer ook back-up, herstart en apparaatdetectie. Wijzig geen rechten op de productiemappen tijdens de proef.

## Onderhoud na deze sprints

- Begin bij het zoekcontract om gedeelde typen, cliënt en OpenAPI gelijk te houden. Test één voorbeeldantwoord aan beide kanten. Breid dit per gewijzigd endpoint uit.
- Splits `AudioContext.tsx` pas verder zodra de hersteltests groen zijn. Begin met de synchronisatie van de kamerstatus en laat de bestaande interface intact.
- `server/src/providers/tidal.ts` geeft bij `getArtists` ook na aanmelden een lege lijst terug. Controleer eerst waar de app die methode gebruikt. Toon daar zo nodig “Niet ondersteund” zolang de koppeling ontbreekt. Houd volledige Tidal-weergave uitgeschakeld.

## Controle van de uitgangssituatie

De werkmap bevatte vóór dit onderzoek al een lokale verwijdering van `.github/workflows/ci.yml`. Het bestand bestaat nog in HEAD. Controleer vóór de volgende commit of de verwijdering bedoeld is. De status van de online CI is niet vastgesteld. De bestaande wijziging is ongemoeid gelaten.

### Lokale verificatie op Windows

| Controle                         | Uitkomst                                                                                                                                                    |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript en ESLint             | Beide geslaagd                                                                                                                                              |
| Standaard Vitest-opstart         | esbuild kreeg geen leestoegang tot een bovenliggende map. De suites zijn daarom met `--configLoader runner` gestart                                         |
| Server, Node 26.15.0             | 171 geslaagd, 123 mislukt, 507 overgeslagen. De aanwezige better-sqlite3-module gebruikt ABI 137, Node 26 vraagt 147. Ook de opstarttest kreeg een time-out |
| Client, Node 26.15.0             | 290 geslaagd, 57 mislukt. Waarschuwing over ontbrekende localStorage. De afzonderlijke oorzaken zijn nog niet allemaal vastgesteld                          |
| Gerichte herhaling, Node 24.24.0 | Alle 42 bestaande tests in search-service, providers en playback-resolver geslaagd. De aanvullende proef bij punt 2 toonde een ontbrekend testgeval aan     |

**Eerste technische stap** — Gebruik een aparte, schone checkout met Node 24 en voer `npm ci`, `npm run typecheck`, `npm run lint`, `npm test` en `npm run build` uit. Herhaal op Node 22 zoals de workflow in HEAD voorschrijft. Leg de ontwikkelversie vast in een versiebestand en vermeld die in de README. Onderzoek resterende fouten per suite. Tel de fouten op Node 26 niet automatisch als appdefecten.

De volledige suites zijn niet opnieuw op Node 24 gedraaid. De productiebuild, de online diensten, de NAS en de speakers zijn buiten deze lokale analyse gebleven. Er zijn geen wijzigingen aan appcode, afhankelijkheden of configuratie aangebracht.
