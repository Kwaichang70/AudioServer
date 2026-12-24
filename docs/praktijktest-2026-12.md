# Praktijktest sprint 3 en 4: kamers, NAS en herstel

Hoort bij het [verbeterplan van december](AudioServer-verbeterplan-2026-12.md).
De code en de geautomatiseerde tests zijn klaar. Deze proeven hebben de echte
NAS, speakers of een telefoon nodig en zijn **nog niet gedaan**. Vul de
velden met ✏️ in.

Maak vooraf een back-up ([backup-restore.md](backup-restore.md)) en noteer de
versie: Settings → About → ✏️

## 1. Herstel na uitval

| Proef                                                                            | Goed als                                                                                                      | Uitkomst |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------- |
| App zichtbaar op de tablet, container 5 minuten stoppen, starten, niets aanraken | Na 3 s de balk "No connection to AudioServer". Binnen 30 s na `/api/health/ready` weer de juiste kamer en rij | ✏️       |
| Hetzelfde, met "Reconnect now" zodra de server gereed is                         | Meteen verbonden                                                                                              | ✏️       |
| Wifi uit en aan, daarna direct tweemaal van kamer wisselen                       | Alleen de laatste kamer in beeld, niets begint vanzelf te spelen, elke tik werkt één keer                     | ✏️       |
| Afmelden op een ander apparaat terwijl de tablet verbonden is                    | Tablet toont het inlogscherm en blijft daar                                                                   | ✏️       |

## 2. Speakers

Gebruik eigen testbestanden. Laat een vak leeg als je het apparaat niet hebt.

| Apparaat   | Start | Pauze | Volgende | Overgang (gapless?) | Na 30 s netwerk eraf | Qobuz via "▶ qobuz" bij zoeken |
| ---------- | ----- | ----- | -------- | ------------------- | -------------------- | ------------------------------ |
| Sonos ✏️   | ✏️    | ✏️    | ✏️       | ✏️                  | ✏️                   | ✏️                             |
| DLNA ✏️    | ✏️    | ✏️    | ✏️       | ✏️                  | ✏️                   | ✏️                             |
| Volumio ✏️ | ✏️    | ✏️    | ✏️       | ✏️                  | ✏️                   | ✏️                             |

**Twee kamers tegelijk tijdens een scan.** Start een scan met `force` en
vergelijk met dezelfde scan zonder weergave.

| Meting     | Zonder weergave | Met twee kamers |
| ---------- | --------------- | --------------- |
| Scantijd   | ✏️              | ✏️              |
| CPU (DSM)  | ✏️              | ✏️              |
| Geheugen   | ✏️              | ✏️              |
| Haperingen | n.v.t.          | ✏️              |

De conversiemeting staat in [r10-besluit.md](r10-besluit.md), hoofdstuk 4. De
standaardinstelling blijft staan tot die meting en de luisterproef klaar zijn.

## 3. Zoeken en scannen op de NAS

De benchmarks gebruiken een eigen tijdelijke database en raken je bibliotheek
niet. Ze schrijven wel 50.000 kleine bestanden naar `/tmp` in de container;
controleer eerst de vrije ruimte. Draai elk commando drie keer.

```bash
docker exec audioserver-audioserver-1 df -h /tmp
docker exec audioserver-audioserver-1 npm run bench:search --workspace=server -- tracks=50000
docker exec audioserver-audioserver-1 npm run bench:scan --workspace=server -- tracks=50000
```

`bench:scan` meet ook hoe lang een zoekactie duurt terwijl de scan loopt.

| Meting (p95)           | Run 1 | Run 2 | Run 3 |
| ---------------------- | ----- | ----- | ----- |
| Traagste zoekklasse    | ✏️    | ✏️    | ✏️    |
| Traagste Focus-klasse  | ✏️    | ✏️    | ✏️    |
| Zoeken tijdens de scan | ✏️    | ✏️    | ✏️    |
| Zoeken in rust         | ✏️    | ✏️    | ✏️    |
| Eerste scan (s)        | ✏️    | ✏️    | ✏️    |
| Herhaalde scan (s)     | ✏️    | ✏️    | ✏️    |

Model ✏️ · DSM ✏️ · schijf ✏️ · Docker ✏️

Boven 300 ms: eerst de traagste lokale query en het queryplan bekijken
(`EXPLAIN QUERY PLAN`), dan pas een andere zoektechniek overwegen.

## 4. Lange lijsten op de telefoon

Open Tracks en scrol door tot 50, 500 en 2.000 rijen. Doorladen gaat vanzelf.

| Rijen | Hapert het zichtbaar? | Geheugen | Lange taken (> 50 ms) |
| ----- | --------------------- | -------- | --------------------- |
| 50    | ✏️                    | ✏️       | ✏️                    |
| 500   | ✏️                    | ✏️       | ✏️                    |
| 2.000 | ✏️                    | ✏️       | ✏️                    |

Alleen bij een herhaalbare vertraging lijstvirtualisatie toevoegen.

## 5. Toegang en gewone gebruiker

- Welke clients gebruiken `/mcp`? ✏️ Zijn het alleen Jarvis en Grokbot via
  Tailscale, zet dan `MCP_ACCESS=tailscale` ([mcp.md](mcp.md)). De connector
  op grok.com werkt dan niet meer. De standaard is niet gewijzigd.
- Container zonder rootrechten: alleen op een aparte installatie proberen, met
  lezen op de muziekmap en schrijven op een **nieuw** datavolume. Controleer
  back-up, herstart en apparaatdetectie. ✏️
