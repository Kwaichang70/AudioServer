# Performance measurements

Numbers to decide on, not to impress with. Every row says how it was
measured, so it can be repeated on the NAS.

## Library scan (plan §6, "Grote bibliotheken")

```bash
npm run bench:scan --workspace=server -- tracks=50000
```

The benchmark writes 50 000 tiny but real FLAC files (tags only, 10 per
album), runs the real scanner on a throw-away database, then scans again with
nothing changed. Tag reading is cheap for these files, so the numbers isolate
what the scanner and the database add; real files on a NAS disk add I/O time
on top.

Measured on 8 Nov 2026 in a 4-core Linux container (Node 22), so not the NAS
itself:

| Build                        | First scan    | Rescan, nothing changed | Time per 1000 files during the first scan |
| ---------------------------- | ------------- | ----------------------- | ----------------------------------------- |
| Before (`e0ba630`)           | 528 s (95/s)  | 132 s (379/s)           | 3.0 s at the start → 22.3 s at the end    |
| After (indexed path lookups) | 120 s (417/s) | 11 s (4 494/s)          | 2.7 s → 2.6 s, flat                       |

**What it was.** For every file the scanner asked "is this path known?" and,
for a new file, "is this the same path with other slashes?" (B14). Neither
lookup had an index, so each was a full scan of the tracks table: the cost
per file grew with the library, which is the rising last column. A nightly
or watcher rescan of an unchanged 50 000-track library took over two minutes
for the same reason.

**What changed.** `idx_tracks_file_path` and an expression index on
`REPLACE(file_path, '\', '/')` that matches the scanner's query exactly
(`server/src/db/index.ts`, `EQUIVALENT_PATH_SQL` in `scanner.ts`). The test
`scan-indexes.test.ts` fails when either lookup stops using its index. The
indexes are created on start-up (`CREATE INDEX IF NOT EXISTS`); the schema
version stays 21. On an existing database the first start builds them once,
which takes seconds.

## Search and Focus

```bash
npm run bench:search --workspace=server -- tracks=50000
```

Ranked search, filtered album/track pages and facet counts on a 50 000-track
library, against a p95 target of 300 ms (V07.3, R05.1). Run it on the NAS
before deciding on FTS5.

Local reference, 24 Dec 2026: Node 22 container on a Windows development PC that
was also running other work, so not the NAS and not a quiet machine. p95 in ms,
100 rounds per search class and 25 per Focus class, 50 000 tracks:

| Slowest class of its kind                | Run 1 | Run 2 | Run 3 |
| ---------------------------------------- | ----- | ----- | ----- |
| Search ("contains" in run 1–3)           | 55    | 54    | 28    |
| Focus ("unplayed + plays", "sort plays") | 218   | 85    | 108   |

All under 300 ms here. This gives no reason for FTS5, but the decision waits
for the same command on the NAS.

### Searching while a scan runs

`bench:scan` also searches four times a second during the first scan and for ten
seconds afterwards. The time counts from the moment the search was due, so
waiting for the scanner is included. Same machine, same day, in ms:

| Files  | During the scan: p50 / p95 / max | At rest: p50 / p95 / max |
| ------ | -------------------------------- | ------------------------ |
| 20 000 | 6.8 / 30 / 276                   | 9.5 / 15 / 16            |
| 5 000  | 2.6 / 42 / 141                   | 3.4 / 7 / 16             |
| 5 000  | 3.3 / 63 / 287                   | 3.7 / 7 / 7              |
| 5 000  | 1.9 / 17 / 83                    | 3.0 / 6 / 7              |

The library grows from empty during the scan, so p50 there is not comparable
with "at rest"; p95 and max show the waiting. This is `searchLocal` in the
scanner's own process, without HTTP or a browser. 50 000 files with searches
was not run here; that belongs on the NAS.

The scan itself did 110–159 files/s here with the searches, and 75 and 158 in
two runs without them, against 417 in the November container. Runs of the
same code differed by a factor of two, so these say something about the
machine, not about the scanner. The time per 1000 files stayed flat at 20 000
(7.1 → 6.8 s).

## Lists in the browser

Album and artist pages load 60 items per page from the server, tracks 100, and
they add pages as you scroll until the end (since December without a stop after
the first page), so the first render is bounded. The
plan's rule is to add virtualisation only after measuring a slowdown on a
real phone with a long scrolled list; that measurement has not been done.
