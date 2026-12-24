# Architecture

High-level overview of how the AudioServer pieces fit together. See the
[README](../README.md) for a feature-list and quick start; this document
focuses on the data flow.

## System diagram

```mermaid
graph TB
  subgraph Client["Client (React 19 SPA)"]
    UI[Pages + Components]
    AC[AudioContext + ProgressStore]
    APIC["api/client.ts<br/>(Bearer + stream-token)"]
    SW["Service Worker<br/>(cover cache)"]
  end

  subgraph Server["Server (Express, Node ESM)"]
    MW["Middleware chain<br/>helmet → cors(/api) → json → ratelimit → requestLogger → attachUser → requireAuth"]
    R[/Routes/]
    SVC["Services<br/>scanner / playback / scrobbler / coverart / librespot"]
    SIO[Socket.IO]
    ERR[errorHandler + notFoundHandler]
  end

  subgraph Storage
    DB[(SQLite<br/>better-sqlite3 + Drizzle)]
    FS[/Music files<br/>NAS / local FS/]
    VOL[/audioserver-data volume/]
  end

  subgraph External
    TIDAL[Tidal API]
    SPOT["Spotify (Librespot subprocess)"]
    LFM[Last.fm / ListenBrainz]
    DLNA[DLNA / Sonos renderers on LAN]
  end

  UI --> AC
  AC --> APIC
  UI --> APIC
  APIC -->|HTTP + JWT| MW
  MW --> R
  R --> SVC
  R --> DB
  SVC --> DB
  SVC --> FS
  SVC --> TIDAL
  SVC --> SPOT
  SVC --> LFM
  SIO -->|device events| AC
  SVC --> SIO
  SVC --> DLNA
  SW -.->|caches| APIC
  DB --> VOL
```

## Request lifecycle (typical /api call)

```mermaid
sequenceDiagram
  participant B as Browser
  participant SW as Service Worker
  participant E as Express
  participant H as Route handler
  participant D as SQLite
  participant S as Socket.IO

  B->>SW: GET /api/library/albums?page=1
  SW->>E: Forward (network-first)
  E->>E: helmet → cors(/api) → json → rate-limit → requestLogger
  E->>E: attachUser (parse JWT)
  E->>E: requireAuth (skip non-/api; allow public paths)
  E->>H: Route matches /library/albums
  H->>D: SELECT id, title, ... FROM albums LIMIT ? OFFSET ?
  D-->>H: rows
  H-->>B: 200 { data, meta }
  Note over S: Socket.IO is separate;<br/>device updates push state to subscribed clients
```

## Module ownership

### `server/src/`

| Folder              | Purpose                                                                                                                                                                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config.ts`         | zod-validated env loading. Fails fast on missing/weak `JWT_SECRET` in prod.                                                                                                                                                                     |
| `db/`               | Drizzle schema + sqlite init. Lightweight `runMigration()` helper for column adds on existing DBs.                                                                                                                                              |
| `middleware/`       | `auth.ts` (attachUser + requireAuth + signed stream tokens), `errorHandler.ts`, `rateLimiter.ts`, `requestLogger.ts`.                                                                                                                           |
| `routes/`           | One file per `/api/<area>` namespace. Each route uses `validate({ body })` from `utils/validate.ts` for inputs.                                                                                                                                 |
| `services/`         | Long-lived singletons: `scanner` (library walker), `playback` (queue + state machine), `scrobbler` (Last.fm/ListenBrainz queue with retry), `coverart` / `coverart-fetch`, `device-monitor` (DLNA discovery), `librespot` (subprocess manager). |
| `providers/`        | `MusicProvider` implementations: `local`, `tidal`, `spotify`, `qobuz` (disabled). The registry exposes `getActiveProviders()` for merged search.                                                                                                |
| `socketio.ts`       | WebSocket init + namespacing for device + scan progress events.                                                                                                                                                                                 |
| `utils/validate.ts` | zod request validation middleware.                                                                                                                                                                                                              |

### `client/src/`

| Folder                     | Purpose                                                                                                                                                              |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api/client.ts`            | Single `fetchApi` wrapper that attaches Bearer + handles `ApiError`. Plus stream-token cache for `<img>`/`<audio>` URLs.                                             |
| `context/AudioContext.tsx` | Playback orchestrator. Currently centralised; `currentTime/duration` was split out to `ProgressStore.ts` to avoid re-rendering the whole tree on every `timeupdate`. |
| `hooks/useAudio.ts`        | Web Audio chain + crossfade + ReplayGain. Only attaches `createMediaElementSource` for same-origin URLs (CORS would silence cross-origin streams).                   |
| `hooks/useInfiniteLoad.ts` | Paginated list state + `useAutoLoadMore` (IntersectionObserver).                                                                                                     |
| `hooks/useSocket.ts`       | Socket.IO client + device-event distribution.                                                                                                                        |
| `pages/`                   | Route-level components. Lazy-loaded via `React.lazy`.                                                                                                                |
| `components/`              | Shared UI: NowPlayingBar / NowPlayingFull, AlbumCover, ErrorBoundary, Toast, DeviceSelector, SortableList.                                                           |
| `public/sw.js`             | Service worker: network-first for shell, cache-first for covers (with `?t=` token stripped from cache keys).                                                         |

### `shared/src/`

Type-only package. `Track`, `Album`, `Artist`, `Playlist`, `NowPlaying`,
`MusicProvider`, `DeviceController`. Resolved by the client via Vite `paths`
alias to source (no dist build required at consumer time).

## Key design decisions

**Provider pattern.** Every music source implements `MusicProvider`
(`shared/src/provider.ts`). The registry's `searchAll()` fans out to all
authenticated providers in parallel and merges results with a priority order
(local > qobuz > tidal > spotify).

**Device pattern.** Every output target implements `DeviceController`
(`shared/src/device.ts`). Currently DLNA / Sonos. `playbackService` routes
play/pause/seek to the controller for the selected device, or to the browser
audio element directly.

**One playback session (V03).** `services/playback.ts` owns the household
queue; every client mirrors it. The contract, enforced by
`routes/playback.ts` and asserted in `__tests__/playback.test.ts`:

- A queue ITEM (`itemId`) is one occurrence of a track. Position, remove,
  move, "play this one", restart recovery and every event use item ids, so
  A → B → A → C plays four positions instead of jumping back to the first A.
- Every mutation bumps a `revision` (persisted in `playback_state`). Commands
  answer with the full snapshot (`GET /api/playback/session` gives the same);
  `expectedRevision` on remove/move turns an edit against an outdated view
  into `409 StaleRevision` + the fresh snapshot; `commandId` makes retries
  idempotent (same id → same result, applied once).
- Mutations require the `X-Client-Id` header (a per-tab id from the SPA).
  A page without it is from before this protocol and gets `426` ("reload")
  instead of silently overwriting the queue.
- Events (`playback:snapshot` on connect and on `playback:sync`,
  `playback:queue`, `playback:state`, `playback:track-changed`) carry the
  revision and the `origin` (client id + session, or `server`). A tab acts on
  the responses of its own commands, mirrors everything from other tabs
  without starting audio, and starts a track from a server-side advance only
  when it is the controlling tab and the NAS cannot stream that track itself
  (provider tracks).
- `/queue/clear` drops the upcoming items and lets the current track finish;
  `/stop` stops now and keeps the queue.
- The device monitor only writes transport state for the session's active
  device; other monitored speakers only feed the UI.
- `playback.ts` imports neither Socket.IO nor device code: the server is
  injected as an event sink (`setEventSink`) and device dispatch via hooks,
  so the module loads in any import order (`__tests__/playback-imports.test.ts`).

**Server-driven playback (V04).** For DLNA/Sonos/Volumio the NAS itself
plays the queue (`services/server-player.ts`), so albums continue while every
tablet sleeps:

- `services/playback-resolver.ts` is the one place that knows what each
  source can do (`GET /api/playback/capabilities`): local files → LAN url
  with a fresh `system` stream token; Qobuz → freshly signed CDN url per
  play; radio → station url; Spotify → external player only (SDK/Connect);
  Tidal → no full playback.
- `dispatch()` resolves, hands the url to the renderer with a timeout,
  retries once with a _new_ url (an expired Qobuz url is replaced, not
  retried) and records the outcome as `snapshot.dispatch`
  (`loading` → `playing` | `client` | `skipped` | `error`), pushed as
  `playback:dispatch`. The UI shows skips and errors as toasts.
- Unplayable policy (`PLAYBACK_UNPLAYABLE_POLICY`): `skip` (default) moves
  on, at most 3 in a row, then stops with an error; `stop` stops at once.
  Spotify on a speaker is left to the controlling tab when one is connected,
  otherwise it counts as unplayable.
- Ownership (`owner_user_id`, `server_managed`) is persisted. After a
  restart `reconcileAfterRestart()` asks the speaker: still playing → keep
  driving it; idle → session stopped with a visible reason; only
  `PLAYBACK_RESUME_ON_RESTART=true` re-sends the current item.
- The device monitor never overlaps polls of one device, times a status
  request out at 5 s, and when a pinned device stays unreachable it tells the
  server player, which stops the session instead of keeping a fictitious
  "playing".

**Listening sessions (V05).** "Listened" has one meaning. Every track start
— one open session per zone, so two rooms listen at the same time —
opens a row in `listening_sessions` (`services/listening.ts`) with a metadata
snapshot (title, artist, album, ids when local, duration, source), a UTC
start time and a listened-time counter; history, statistics and scrobbles all
derive from that row, the old `play_history` table is read-only legacy
(copied over by migration 0004; rows whose time was never recorded keep
`started_at = NULL` and are shown as "time unknown", never given an invented
time).

- Listened time is confirmed playing time: the device monitor's samples for a
  speaker the NAS drives, `POST /api/playback/progress` every 10 s from a
  browser that plays itself. Each confirmed interval is capped at 45 s, so a
  tab that vanishes adds at most one cap; pausing stops the clock; seeking
  and skipping add nothing; two controllers cannot double-count because a
  confirmation only credits the time since the previous one.
- A listen qualifies by Last.fm's rule: track longer than 30 s and at least
  half of it, or four minutes, heard. Unknown length: four minutes. Failed
  plays end the session `failed`; an immediate skip ends it unqualified. Only
  qualified sessions appear in history, "recent", top lists and
  `GET /api/history/stats`.
- One scrobble per session and service: the session id is stored on the
  `scrobble_queue` row under a unique `(session_id, service)` index, so a
  retry, reconnect or second controller cannot submit twice. The submission
  carries the start time. Radio never scrobbles; Spotify only with
  `SCROBBLE_SPOTIFY=true` (Spotify scrobbles itself). A disabled service
  keeps its rows pending instead of burning retries; sent rows are pruned
  after 30 days.
- Restart: sessions left `active` by a previous run are closed with what they
  had accrued (a qualifying one still gets its single scrobble); a speaker
  found still playing opens a fresh session on its first status sample.
- `PlaybackService` knows none of this: it calls an injected
  `ListeningObserver` (`trackStarted`, `transport`, `heartbeat`, `failed`),
  the same pattern as the event sink and the server-player hooks.
- Timestamps: every Drizzle timestamp column has a schema default now
  (`$defaultFn`), because Drizzle writes an explicit NULL for an omitted
  column and the SQL `DEFAULT (unixepoch())` never fired. New favorites,
  playlists and library rows get a UTC time.

**Library preservation (V06).** A track's row id is its identity; the file
path is only where it lives now (`services/scanner.ts`).

- Every scanned file stores `file_size`, `file_mtime`, a `fingerprint`
  (sha1 of size, duration in ms, title, artist, album, track and disc
  number) and the `scan_version` that processed it. Unchanged size + mtime
  means the file is skipped; a bump of `SCAN_VERSION` or `POST
/api/library/scan?force=true` re-reads everything once.
- A file at a new path is the same track when exactly one row has the same
  fingerprint and that row's old file is gone: the row is relinked (path,
  size, mtime updated), so playlists, favorites and history follow. Two such
  rows, or the old file still present, and the file is new; the case is
  counted as doubtful and left to the admin. Same title and artist alone is
  never a match. An album folder that moves gets a new album row (the folder
  is part of the edition key) and its favorite follows when the heir is
  unambiguous.
- Files that vanished under a fully readable root become
  `availability = 'missing'` with `missing_since`; nothing is deleted. Roots
  or subdirectories that could not be read never make their music missing.
  Missing tracks stay in albums and playlists (dimmed, streaming answers
  404 `TrackMissing`), come back automatically when the file reappears, and
  are listed with candidates by `GET /api/library/missing` (`strong` =
  fingerprint, `weak` = title + artist). `POST /missing/:id/relink` moves a
  missing track's user data to a chosen available track;
  `POST /missing/purge` is the one explicit deletion.
- `scan_runs` records every scan: roots, readable roots, failed roots with
  the directories that failed, counts (new, updated, relinked, missing,
  recovered, errors), trigger, forced, timestamps, outcome. `GET
/api/library/scan/runs` lists them, `/scan/status` carries the last
  successful run and the configured roots, `/api/health` derives
  `lastScanAt` from it, and Settings shows it with a "Clean up missing"
  action. A run interrupted by a restart is closed as failed at startup.
- `WATCH_LIBRARY` reaches the container through `docker-compose.yml`.

**Search (V07).** Three layers, each with one job.

- `providers/registry.ts` merges what every source returned. The comparison
  key is Unicode-safe (accents stripped, punctuation removed, letters of
  every script kept, so two different Japanese titles no longer collapse
  into one empty key). Items merge only when artist and base title match,
  their edition labels match (`version` from the source, or parsed from a
  title suffix such as "(Live)", "[2011 Remaster]", "- Radio Edit") and
  their durations lie within 10 s. The merged result keeps `availableOn`
  (older clients) and `alternatives`: one `{source, id, albumId, version,
duration, quality, playability}` per source, so a different source is
  played with its own item id, never by a name lookup. Answers are merged in
  source order, not in order of arrival.
- `services/search.ts` adds `playability` per track from the same resolver
  that drives playback (`browser`, `server`, `external`, `playable`,
  `reason`; a missing local file is `missing-file`), also for every
  alternative, and applies the filters (`sources`, `quality=lossless|hires`,
  `format`). The filter judges each candidate **before** merging: a local mp3
  no longer hides the lossless version at Qobuz. For Qobuz and Tidal
  "lossless" is what the source offers; what the speaker receives is in the
  audio path panel. `sources` left out means every source; empty or without a
  known source is a `400`, never "everything". `searchAll` gives every
  source the same time budget (`SEARCH_PROVIDER_TIMEOUT_MS`); a slow source
  is `timeout`, a broken one `error`, an unconfigured one `unavailable`,
  reported in `sources[]` next to the results. The adapters swallow their own
  errors for other callers; the search asks them not to (`throwOnError`),
  otherwise an outage looked like "nothing found". Local results never wait for
  a streaming source.
- One example answer, `shared/fixtures/search-response.json`, holds the
  server, the OpenAPI schema and the search page to the same contract
  (`search-contract.test.ts` and `.tsx`).
- `services/local-search.ts` is the ranked local query used by both
  `/api/library/search` and the local provider: exact title, then prefix,
  then contains, then other fields; NOCASE indexes on title, artist and
  album names; missing files sort last within a rank and carry
  `availability`. LIKE wildcards in the query are escaped.
- FTS5 was measured, not assumed: `npm run bench:search` seeds 50 000
  synthetic tracks (with non-Latin names) and reports p50/p95/max per query
  class. On the development container p95 stays under 20 ms for every
  class; on the Synology itself (container, 50 000 tracks) p95 is 41–51 ms.
  Both are far under the 300 ms target, so no virtual table was added.

**Web app shell (V08).** The service worker is generated at build time
from `client/sw/sw.template.js` (Vite plugin in `client/vite.config.ts`),
with the build id and the exact list of hashed assets of that build.

- The shell cache is pinned to one build (`audioserver-shell-<id>`): its
  `index.html` only references the assets cached next to it, so a release
  can never produce the old-HTML/new-assets white page. Navigation is
  network-first with the cached shell as fallback, then `offline.html`;
  hashed assets are cache-first; API and socket traffic is never
  intercepted; covers are cached under a token-free key and capped at 400.
  Only `audioserver-*` caches are ever deleted.
- A new worker waits. The app shows "A new version is ready, reload now"
  (`AppStatusBanners`); only then does it send `SKIP_WAITING`, and the
  `controllerchange` that follows reloads once. Dev serves a network-only
  worker (`client/public/sw.js`).
- Offline shows an honest banner: speakers driven by the NAS keep playing;
  nothing here promises offline music. When the server is gone but the
  network is not, a second banner says so and offers "Reconnect now". The
  socket never stops trying: the wait grows to 10 s and an attempt gives up
  after 10 s, so the app is back within 30 s of the server, also on a tablet
  that is never touched. Nothing sent while offline is replayed; the server
  sends one snapshot per room on connect. A revoked login does stop it. On
  return to the foreground, or when the network is back, the
  socket asks for a fresh snapshot (`playback:sync`) or reconnects at once, and
  the auth layer renews a token that has less than a week left
  (`POST /api/auth/refresh`, sliding 30-day sessions).
- Getting started (Home): library (scan state, unreadable roots), streaming
  sources (configured vs signed in) and output (chosen speaker reachable or
  not), each with one next step. Dismissable; returns while the library is
  empty.
- Accessibility: labelled login fields with an announced error, a labelled
  hamburger with `aria-expanded`, 44 px touch targets on navigation, queue
  and banner actions, visible focus rings. A refused `play()` promise
  (autoplay policy) clears the playing state and prompts "press play";
  the play button retries.
- Diagnostics: `GET /api/health/diagnostics` (admin) returns versions
  (`package.json`, `VCS_REF` build id), schema, counts, last scan, playback
  state, provider status and the last 50 warnings/errors kept in memory by
  the logger, with tokens, secrets and paths redacted. `/api/health` carries
  `version` and `buildId`; Settings → About shows them next to the app and
  cached-shell build ids and offers "Copy diagnostics".

**Auth surface.** Three hooks: `attachUser` (always-on, never fails —
resolves the Bearer token to a revocable session row and populates
`req.userId` / `req.sessionId` / `req.userRole`), `requireAuth` (gates every
`/api/*` path except setup-status, login/logout/register, `/auth/me`, the
health probes, the OpenAPI document and the CSP report sink; there is no
zero-users bypass, the first admin is created with a setup code) and
`requireAdmin` for household-wide mutations (see `docs/permissions.md`).
Signed stream tokens cover the `<img>`/`<audio>` flow where the browser can't
send Authorization headers; they are bound to a session (or to the server
itself for device playback) and die with it. Helmet sends a
`Content-Security-Policy-Report-Only` header; violations land in the log via
`POST /api/csp-report`.

**Track transitions and the audio path (V11).** `services/output-capabilities.ts`
asks each output what it can do — DLNA and Sonos publish their action list and
the formats they accept — and whatever a device does not say stays `unknown`.
When a track starts on a server-driven output, the server hands the renderer
the NEXT url straight away (`SetNextAVTransportURI`) so the device can start it
itself; the monitor recognises that self-made transition by a position that
falls back to the start while the device keeps playing, and the server then
does NOT dispatch that track again (a restart would be audible and is the
"double dispatch" V11 forbids). A renderer that refuses the handover is
remembered as unable and gets the ordinary end-of-track dispatch. Every
boundary lands in `transition_log`, where what the server OBSERVED (poll
resolution, or a browser tab timing its own element swap) and what somebody
MEASURED (a recording, with the method) are separate columns — only the second
can carry "gapless verified", and then only after at least three boundaries
with the worst one deciding. `services/audio-path.ts` describes source,
transfer, renderer and output with a certainty per step: a FLAC source is not
proof of a bit-perfect output.

**Zones (V10).** A zone is a room: its own queue, transport and volume,
bound to exactly one output device (`zones.device_id` is UNIQUE, so two rooms
can never claim the same speaker). `services/zones.ts` holds one
`PlaybackService` per zone — the browser zone keeps the module-level instance
the rest of the server imports — and hands each of them the same hooks, event
sink and listening observer. Requests carry `X-Zone-Id` (or name a device the
zone owns); an unknown zone answers 404 rather than steering another room.
Device status is routed to the zone that owns the device, the server player
keeps its active device, dispatch sequence and skip counter per zone, and
socket events carry their `zoneId` so a client applies only its own room's.

**Personal vs household data (V09).** The library, the playback session, the
output devices and the provider tokens belong to the household; playlists,
smart playlists, favorites, listening history, statistics and scrobble
accounts belong to one account (`user_id`, plus a `shared` flag on both
playlist tables). Every personal route resolves its owner through
`utils/ownership.ts`; a read never returns another user's rows and an id that
is not yours answers 404, never 403 — "forbidden" would confirm the id
exists. The migration hands pre-V09 rows to the oldest admin, and rebuilds
`favorites` and `scrobble_config` once: their single-listener rules
(`UNIQUE(item_type, item_id)`, `id INTEGER PRIMARY KEY DEFAULT 1`) live
inside the CREATE TABLE where ALTER cannot reach them.

**Playlist items (V12.1).** A playlist item is a stable source reference plus
a metadata snapshot, not a pointer into the local library
(`services/playlist-items.ts`). `playlist_tracks` carries `item_id` (the
identity of that position, so two copies of one track are two items),
`track_id` + `source`, and the title, artist, album and duration the item had
when it was added. A local item is shown from its live library row while the
file is there and falls back to the snapshot when it is not; an external item
has only the snapshot, because the server has nowhere else to read it from.

No stream URL is ever stored: a Qobuz URL is signed per play and expires, a
local stream carries a token, so both are resolved at playback through
`playback-resolver.ts`. Availability is computed per read and never written
down — the library is rescanned and a provider logs in and out, so yesterday's
answer is not evidence about today. An item that cannot be played keeps its
place in the list with one sentence saying why, and is skipped when the
playlist is played. M3U export covers local items only: an M3U line is a path
or a fixed URL, which is exactly what an external item does not have, so those
are written as comments and counted in `X-Playlist-Export-Skipped`.

**Recommendations (V12.2).** `services/recommendations.ts` resolves a
recommendation against the library with a certainty: `certain` when title and
artist agree apart from case, accents and punctuation, `probable` when they
agree only after a release decoration ("- 2011 Remaster", "(Live)") is
dropped. Only a certain match is playable — a probable one is offered as a
link, because a same-named recording by the same artist can still be a
different take, and starting the wrong one is worse than starting nothing.

Every recommendation carries one sentence of basis, and a listener can switch
the personal basis off (`user_preferences`, keys `rec.useHistory` and
`rec.useFavorites`); with it off nothing from their history is read and the
mix says so. `GET /api/recommendations/mix` builds a mix from the listener's
own library and history alone — no external account — skipping tracks heard in
the last month and files marked missing.

**Shuffle rounds (V12.3).** `services/shuffle.ts` replaces random-with-
replacement: a round is an order over the queue in which every position plays
exactly once. Only an empty round repeats anything, and only when repeat is
`all`; with repeat off the round is the queue, so playback ends when
everything has been heard once. Inside a round, tracks the listener has not
heard in the last month (or ever) are drawn before the rest, each group
shuffled, and anything that cannot play — a local file marked missing, a
provider that is not connected — is left out of the round while staying in the
queue. A queue edit drops the planned order but keeps the memory of what has
already played. Handover in advance (V11.3) is still not offered under
shuffle: the round fixes the next item, but a queue edit rebuilds it, and a
renderer that already holds the old "next" would play the wrong track.

**Sleep timers (E01).** `services/sleep-timer.ts` keeps one timer per zone in
`sleep_timers`, because the feature only matters when the client that set it
is closed or asleep. Modes: `in` (minutes), `endOfTrack`, `endOfAlbum` and
`endOfQueue` — the last being the only one that also means something with
repeat on. The session decides the boundary modes inside `advance()`, the one
place that knows both what just played and what would play next, and
`peekNext()` returns null at a boundary where the music stops so nothing is
handed to a renderer in advance (V11.3). Firing stops the zone through its own
session (which stops the speaker); it does not pause, clear or change volume,
and there is no fade — the server does not control a renderer's volume
envelope. On startup, timers are restored and one that ran out while the
server was down is dropped rather than fired late. An explicit "play next" (R01)
fixes WHICH track would follow, and the timer then judges that track: both
`advance()` and `peekNext()` compare the promised item's album, not the
neighbour of the current one, and stopping leaves the promise in place.

**Identity and credits (R03).** A name is not an identity. Artists, albums
and tracks carry MusicBrainz ids (release and release group separately),
albums their label, catalogue number, release date and original year, tracks
their ISRC, BPM, work and movement. `track_artists` is the relation under the
display text — `tracks.artist_name` still reads exactly as the tag wrote it —
and says who is on a track in which capacity (main, featured, composer,
conductor, performer, producer), which is what makes an "appears on" page
possible. `album_genres` and `track_genres` hold genres as a set for facets.

`services/scanner.ts` reads all of that from the files (scan version 3), so a
Picard-tagged folder is identified without a network call; "feat." and friends
become a featured credit, while "&" is left alone because it usually joins one
act's name. `services/identify.ts` is for the rest: a background job searches
MusicBrainz by artist, title and track count and links only an unambiguous
match — several pressings of one album count as one answer, two different
releases are an admin's choice in Settings. A wrong id would propagate into
every page and every later match, so "not identified" is the preferred answer.
`services/musicbrainz.ts` holds the one shared one-request-per-second queue
for every job, including the cover fetch, which reuses an album's known
release instead of searching again.

**Artist and album pages (R04).** `services/artist-bio.ts` follows an
identity chain — MBID → MusicBrainz url-relation → Wikidata → Wikipedia (nl,
then en) — and falls back to the Last.fm wiki (by MBID when known). Every
biography carries source, link and licence, and is cached in `artist_bios`
(30 days for a hit, 3 for a miss; a failed refresh keeps the stale text).
`/artists/:id/discography` splits own releases into albums, singles & EPs
(≤ 6 tracks and < 30 min, a stated heuristic) and compilations, and derives
"appears on" from `track_artists`; `/artists/:id/top-tracks` is personal.
`services/album-versions.ts` finds local editions by release group or by
artist + title with another edition key, and Qobuz alternatives by
compare-form artist + title with their best quality; a Qobuz that is not
connected or times out is reported per source. `/composers` organises a
composer by work, with untagged pieces listed rather than hidden.

**SQLite + WAL.** Single-process app; better-sqlite3 in WAL mode is fast
enough for 10k+ tracks without a separate DB process. Drizzle ORM for typed
queries; raw SQL where pagination / aggregates need it. Schema changes live
in `initDatabase` (`server/src/db/index.ts`): the six drizzle migration files
create the first tables, everything after is a hand-written, repeatable step
there, up to `SCHEMA_VERSION`. There is no `drizzle-kit generate` step any
more: `schema.ts` describes tables no migration file creates, so a generated
migration would fail on every existing database. Rebuilds of a table run
through `atomically()`, one transaction each.

**ESM end-to-end.** All workspaces `"type": "module"`. In development the
server runs via `node --import tsx/esm server/src/index.ts`, TypeScript on the
fly. The production image runs the compiled `server/dist/index.js` (T01): no
loader, no source and no tests in it. `npm run db:backup` and the other
maintenance scripts go through `server/run-script.mjs`, which uses the
compiled script when there is one and the TypeScript source otherwise.

**Web Audio for ReplayGain.** Opt-in: only active when the user picks a
non-`off` mode in Settings. The chain bypasses `<audio>.volume` and routes
through a `GainNode`. Cross-origin sources (Tidal/Spotify CDNs) skip the
chain because `MediaElementSource` outputs zeros without CORS headers.

## Ownership and recovery

One place for "who owns this state, and what happens when it breaks". Each
row names the module that is the single owner; nothing else writes it.

| State                      | Owner                                                     | When it breaks                                                                                                                                                                                                                                                                                                     |
| -------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Login session              | `server/src/services/sessions.ts` (`sessions` table)      | A token only counts while its row exists, is not revoked and not expired. Only a `401` logs the client out; a network error or `503` puts `AuthContext` in `unreachable` and it retries every 5 s, on `online` and when the app is reopened (B05). Revoking ends sockets and stream tokens too.                    |
| Socket.IO connection       | `server/src/socketio.ts`, `client/src/hooks/useSocket.ts` | The client passes `auth` as a function, so every reconnect sends the current token, not the one from the first connect (B06).                                                                                                                                                                                      |
| Stream tokens              | `server/src/middleware/auth.ts` (signed, session-bound)   | Short-lived and bound to a session: a revoked session's audio and cover URLs stop working.                                                                                                                                                                                                                         |
| Provider OAuth (link flow) | `server/src/services/oauth-transactions.ts`               | One transaction per link attempt, bound to the session that started it, used once (B04). A callback without a matching transaction is refused.                                                                                                                                                                     |
| Provider tokens            | `server/src/services/tokenstore.ts`                       | Stored encrypted (`provider_tokens`; Last.fm and ListenBrainz credentials in `scrobble_config` too, sealed with the same key); each provider refreshes its own and reports its status on `/api/providers/*/status`.                                                                                                |
| Devices                    | `server/src/devices/manager.ts`                           | A speaker that misses one discovery round stays known, offline, until it missed three in a row (`devices/retention.ts`). A command or status request for a speaker that is not known fails with `DeviceUnavailableError` (commands after one shared rediscovery); it never reports success or a made-up "stopped". |
| What a speaker plays       | `server/src/services/device-monitor.ts`, `playback.ts`    | The queue follows the renderer's TrackURI, not a guess from position; a seek is told apart from a track change (B02). The prepared next URI is revalidated after every queue change (B03).                                                                                                                         |
| Sleep timer                | `server/src/services/sleep-timer.ts`, `server-player.ts`  | Firing stops the zone and tells the speaker itself to stop, not only the queue (B03).                                                                                                                                                                                                                              |
| Provider resolution        | `server/src/services/server-player.ts`                    | Resolving a stream URL is bounded by the same timeout as the device command; a late answer is ignored (B09).                                                                                                                                                                                                       |
| Web app release            | `client/sw/sw.template.js` (`RELEASE_ID`)                 | A release is installed with one `addAll`: complete or not at all, so a dropped connection keeps the old version working (B08).                                                                                                                                                                                     |
| Library rows               | `server/src/services/scanner.ts`                          | A track's id survives moves, re-scans and other slashes; per-user marks move with it (B01, B14). Path lookups are indexed (see `docs/performance.md`).                                                                                                                                                             |

## Deployment shapes

| Where                      | How                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------- |
| Local dev                  | `npm run dev` (concurrently runs server + vite dev)                                |
| Production (single host)   | `docker compose up -d --build` — multi-stage build, ~300 MB image                  |
| Synology Container Manager | Same as production; bind `/volume1/music` read-only and a `data` volume for the DB |
| CI                         | GitHub Actions: lint → typecheck → tests → build. No image push (yet).             |

## Open architectural questions

These don't have a fixed answer yet and the codebase has placeholders:

- **Multi-room sync.** Currently each device plays independently. Roon-style
  zone groups (multiple devices with sub-250ms drift) would need an
  NTP-style sync model — likely a master-leader + corrections via
  Socket.IO timestamps.
- **Spotify Web API OAuth on HTTP LAN.** Blocked by Spotify's April 2025
  policy — they only accept HTTPS redirect URIs (or `localhost`). Workaround:
  reverse-proxy with TLS (Synology DSM has a Let's Encrypt integration).
