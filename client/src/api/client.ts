import type { Album, Artist, RadioStation, Track } from '@audioserver/shared';
import { API_BASE, STORAGE_KEYS } from '../constants.js';
import type {
  AlbumFacets,
  HomeData,
  RadioSeedType,
  RadioState,
  QobuzSyncStatus,
  Tag,
  TagDetail,
  TagItemType,
  Bookmark,
  SmartDefinition,
  ApiMeta,
  ApiResponse,
  AudioPath,
  OutputCapabilities,
  TransitionRecord,
  ZoneOverview,
  ZoneTransferResult,
  ZoneGroupInfo,
  ZoneLeveling,
  TranscodeRun,
  ApiKeyInfo,
  ZoneSummary,
  AuthResult,
  DeviceStatusResponse,
  DevicesResponse,
  FavoriteResponseMap,
  FavoriteTrack,
  FavoriteType,
  FetchStatus,
  HealthResponse,
  HistoryEntry,
  LastfmAuthUrl,
  LibrespotStatus,
  LibraryAlbum,
  LibraryArtist,
  LibraryStats,
  LibraryTrack,
  AlbumCredit,
  ComposerDetail,
  ComposerSummary,
  AlbumVersions,
  ArtistBio,
  Discography,
  DoubtfulAlbum,
  TopTrack,
  IdentifyStatus,
  ListenBrainzDiscover,
  MixItem,
  MixMeta,
  RecommendationSettings,
  ListenBrainzStats,
  LocalSearchResults,
  OkResponse,
  PaginatedResponse,
  PlaybackQueueResponse,
  PlaybackSnapshotResponse,
  PlaybackStateResponse,
  SleepTimer,
  SourceCapabilities,
  QueueCommandOptions,
  AddPlaylistItem,
  PlaylistImportMeta,
  PlaylistItem,
  PlaylistItemsMeta,
  ProviderAuthResult,
  ProviderSearchResponse,
  ProviderStatuses,
  QobuzStreamInfo,
  RadioStreamInfo,
  RecentAlbum,
  ScanStatus,
  ScrobbleConfig,
  SessionInfo,
  SetupStatus,
  SimilarArtistsResult,
  SmartPlaylist,
  SpotifyConnectDevice,
  SpotifyPlaybackState,
  SpotifyToken,
  StoredPlaylist,
  TopArtist,
  UserAccount,
  LyricsResult,
  HistoryStats,
  ScanRun,
  ScanStatusResponse,
  MissingTrack,
} from './types.js';

/**
 * Thrown by fetchApi on non-2xx responses. Carries the HTTP status and the
 * server's structured error payload (when available) so callers can react
 * differently to 401/403/404 vs. generic 5xx.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code?: string,
    public requestId?: string,
    /** Structured payload some errors carry (e.g. the fresh snapshot on a 409 StaleRevision). */
    public data?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isStaleRevision(): boolean {
    return this.statusCode === 409 && this.code === 'StaleRevision';
  }

  get isUnauthorized(): boolean {
    return this.statusCode === 401;
  }

  get isForbidden(): boolean {
    return this.statusCode === 403;
  }

  get isNotFound(): boolean {
    return this.statusCode === 404;
  }
}

// Listeners that get notified of every ApiError. NowPlayingBar / a toast
// provider can subscribe to show a unified UI without each call site adding
// its own try/catch.
type ErrorListener = (err: ApiError) => void;
const errorListeners = new Set<ErrorListener>();

export function onApiError(listener: ErrorListener): () => void {
  errorListeners.add(listener);
  return () => errorListeners.delete(listener);
}

// ─── Client identity ─────────────────────────────────────────────
// One id per browser tab (sessionStorage). Sent with every request and the
// socket handshake so the server can tell which tab issued a queue command:
// other tabs then mirror the change without starting audio of their own, and
// a page from before this protocol (no id) is asked to reload instead of
// overwriting the household queue.
let clientId: string | null = null;
export function getClientId(): string {
  if (clientId) return clientId;
  try {
    const stored = sessionStorage.getItem(STORAGE_KEYS.clientId);
    if (stored) return (clientId = stored);
  } catch {
    // sessionStorage unavailable (private mode): fall through to a memory id
  }
  clientId =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    sessionStorage.setItem(STORAGE_KEYS.clientId, clientId);
  } catch {
    // ignore
  }
  return clientId;
}

/** Unique id for a queue command so a retry after a lost response is applied once. */
export function newCommandId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * The room this tab is steering (V10). Set from AudioContext when the output
 * device changes; every request carries it, so a command lands in the room
 * the user is looking at and never in another one.
 */
let activeZoneId: string | null = null;
export function setActiveZone(zoneId: string | null): void {
  activeZoneId = zoneId;
}

async function fetchApi<T>(path: string, options?: RequestInit): Promise<T> {
  const token = localStorage.getItem(STORAGE_KEYS.authToken);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Client-Id': getClientId(),
  };
  if (activeZoneId) headers['X-Zone-Id'] = activeZoneId;
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    headers,
    ...options,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
      message?: string;
      requestId?: string;
      data?: unknown;
    } | null;
    const err = new ApiError(
      body?.message || body?.error || res.statusText || `API error ${res.status}`,
      res.status,
      body?.error,
      body?.requestId,
      body?.data,
    );
    for (const l of errorListeners) {
      try {
        l(err);
      } catch {
        // swallow listener errors so one bad subscriber doesn't poison the rest
      }
    }
    throw err;
  }
  return res.json();
}

// ─── Stream token cache ──────────────────────────────────────────
// <img>/<audio> tags cannot send Authorization headers, so we attach a
// session-scoped HMAC token via ?t=. Token TTL is 1h server-side; we refresh
// 5min early so in-flight requests never hit a 401.
let streamToken: string | null = null;
let streamTokenExpiresAt = 0;
let streamTokenInflight: Promise<string> | null = null;
let streamTokenTimer: ReturnType<typeof setTimeout> | null = null;
// Bumped by clearStreamToken() (sign-out, account switch). A request started
// under an older generation may still answer; its token belongs to a session
// that ended and must not refill the cache (plan §6).
let streamTokenGeneration = 0;

// withToken() is synchronous (it runs during render), so the cached token must
// be kept fresh proactively: without this, every cover <img> and local stream
// silently starts failing ~1h into a listening session.
function scheduleStreamTokenRefresh(delayMs: number): void {
  if (streamTokenTimer) clearTimeout(streamTokenTimer);
  streamTokenTimer = setTimeout(() => {
    if (!localStorage.getItem(STORAGE_KEYS.authToken)) return; // logged out
    fetchStreamToken().catch(() => scheduleStreamTokenRefresh(60_000));
  }, delayMs);
}

async function fetchStreamToken(): Promise<string> {
  const generation = streamTokenGeneration;
  const res = await fetchApi<{ data: { token: string; expiresIn: number } }>('/auth/stream-token');
  if (generation !== streamTokenGeneration) {
    // Signed out while this was on its way: hand it to nobody's cache.
    throw new Error('Stream token request outlived its session');
  }
  streamToken = res.data.token;
  streamTokenExpiresAt = Date.now() + (res.data.expiresIn - 300) * 1000;
  // Renew well before the cached copy goes stale (timers in background tabs
  // may be throttled; the visibilitychange hook below covers that gap).
  scheduleStreamTokenRefresh(Math.max((res.data.expiresIn - 600) * 1000, 60_000));
  return streamToken;
}

// Returning to a tab that slept past the renewal timer: refresh immediately.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && streamToken && Date.now() >= streamTokenExpiresAt) {
      ensureStreamToken().catch(() => {});
    }
  });
}

export async function ensureStreamToken(): Promise<string> {
  if (streamToken && Date.now() < streamTokenExpiresAt) return streamToken;
  if (!streamTokenInflight) {
    const request = fetchStreamToken().finally(() => {
      if (streamTokenInflight === request) streamTokenInflight = null;
    });
    streamTokenInflight = request;
  }
  return streamTokenInflight;
}

export function clearStreamToken(): void {
  streamTokenGeneration++;
  streamTokenInflight = null; // the next ensureStreamToken() asks afresh
  streamToken = null;
  streamTokenExpiresAt = 0;
  if (streamTokenTimer) {
    clearTimeout(streamTokenTimer);
    streamTokenTimer = null;
  }
}

function withToken(url: string): string {
  if (!streamToken) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}t=${encodeURIComponent(streamToken)}`;
}

export interface SmartPlaylistRule {
  field: 'genre' | 'year' | 'format' | 'sampleRate' | 'bitDepth' | 'artistName';
  operator: 'equals' | 'contains' | 'greaterThan' | 'lessThan' | 'between';
  value: string;
  value2?: string;
}

/** Search filters shared by the local and the unified search (V07.2). */
export interface SearchFilters {
  sources?: string[];
  quality?: 'lossless' | 'hires';
  format?: string;
}

function searchQuery(q: string, options: SearchFilters): string {
  const parts = [`q=${encodeURIComponent(q)}`];
  // An empty list goes out as an empty list, which the server refuses. Left
  // out it would mean "every source", the opposite of what was chosen.
  if (options.sources) parts.push(`sources=${options.sources.join(',')}`);
  if (options.quality) parts.push(`quality=${options.quality}`);
  if (options.format) parts.push(`format=${encodeURIComponent(options.format)}`);
  return parts.join('&');
}

export const api = {
  // ─── Library ────────────────────────────────────────────────
  getStats: (): Promise<ApiResponse<LibraryStats>> => fetchApi('/library/stats'),
  /** `focus` is a Focus query string (R05.2): sort and filters, already encoded. */
  getArtists: (page = 1, limit = 50, focus = ''): Promise<PaginatedResponse<LibraryArtist>> =>
    fetchApi(`/library/artists?page=${page}&limit=${limit}${focus ? `&${focus}` : ''}`),
  getArtist: (id: string): Promise<ApiResponse<LibraryArtist>> =>
    fetchApi(`/library/artists/${id}`),
  getArtistAlbums: (id: string): Promise<ApiResponse<LibraryAlbum[]>> =>
    fetchApi(`/library/artists/${id}/albums`),
  /** Every available track of an artist, album by album (R01.1). */
  getArtistTracks: (id: string): Promise<ApiResponse<LibraryTrack[]>> =>
    fetchApi(`/library/artists/${id}/tracks`),
  /** Biography with source and licence: Wikipedia via the MBID, Last.fm as fallback (R04.1). */
  getArtistBio: (id: string): Promise<ApiResponse<ArtistBio | null>> =>
    fetchApi(`/library/artists/${id}/bio`),
  /** Albums, singles & EPs, compilations and "appears on" (R04.2). */
  getArtistDiscography: (id: string): Promise<ApiResponse<Discography>> =>
    fetchApi(`/library/artists/${id}/discography`),
  /** This listener's most played tracks by the artist (R04.2). */
  getArtistTopTracks: (id: string): Promise<ApiResponse<TopTrack[]>> =>
    fetchApi(`/library/artists/${id}/top-tracks`),
  getSimilarArtists: (id: string): Promise<ApiResponse<SimilarArtistsResult>> =>
    fetchApi(`/library/artists/${id}/similar`),
  getAlbums: (page = 1, limit = 50, focus = ''): Promise<PaginatedResponse<LibraryAlbum>> =>
    fetchApi(`/library/albums?page=${page}&limit=${limit}${focus ? `&${focus}` : ''}`),
  /** How many albums each filter value would give, with the other filters on (R05.1). */
  getAlbumFacets: (focus = ''): Promise<ApiResponse<AlbumFacets>> =>
    fetchApi(`/library/albums/facets${focus ? `?${focus}` : ''}`),
  getAlbum: (id: string): Promise<ApiResponse<LibraryAlbum>> => fetchApi(`/library/albums/${id}`),
  /** Composers, from the composer credits (R04.4). */
  getComposers: (): Promise<ApiResponse<ComposerSummary[]>> => fetchApi('/library/composers'),
  getComposer: (id: string): Promise<ApiResponse<ComposerDetail>> =>
    fetchApi(`/library/composers/${id}`),
  /** Composers, conductors, performers and producers on an album (R04.3). */
  getAlbumCredits: (id: string): Promise<ApiResponse<AlbumCredit[]>> =>
    fetchApi(`/library/albums/${id}/credits`),
  /** Local editions and Qobuz alternatives, with their quality (R04.3). */
  getAlbumVersions: (id: string): Promise<ApiResponse<AlbumVersions>> =>
    fetchApi(`/library/albums/${id}/versions`),
  getAlbumTracks: (id: string): Promise<ApiResponse<LibraryTrack[]>> =>
    fetchApi(`/library/albums/${id}/tracks`),
  getTracks: (page = 1, limit = 100, focus = ''): Promise<PaginatedResponse<LibraryTrack>> =>
    fetchApi(`/library/tracks?page=${page}&limit=${limit}${focus ? `&${focus}` : ''}`),
  search: (
    q: string,
    limit = 20,
    options: SearchFilters = {},
  ): Promise<ApiResponse<LocalSearchResults>> =>
    fetchApi(
      `/library/search?${searchQuery(q, { ...options, sources: undefined })}&limit=${limit}`,
    ),
  getScanRuns: (limit = 10): Promise<ApiResponse<ScanRun[]>> =>
    fetchApi(`/library/scan/runs?limit=${limit}`),
  getMissingTracks: (): Promise<ApiResponse<MissingTrack[]> & { meta: { total: number } }> =>
    fetchApi('/library/missing'),
  relinkMissingTrack: (
    missingId: string,
    targetTrackId: string,
  ): Promise<ApiResponse<{ playlistRefs: number; favorites: number; sessions: number }>> =>
    fetchApi(`/library/missing/${encodeURIComponent(missingId)}/relink`, {
      method: 'POST',
      body: JSON.stringify({ targetTrackId }),
    }),
  purgeMissingTracks: (ids?: string[]): Promise<ApiResponse<{ purged: number }>> =>
    fetchApi('/library/missing/purge', { method: 'POST', body: JSON.stringify({ ids }) }),
  scanLibrary: (options: { force?: boolean } = {}): Promise<ApiResponse<ScanStatus>> =>
    fetchApi(`/library/scan${options.force ? '?force=true' : ''}`, { method: 'POST' }),
  getScanStatus: (): Promise<ScanStatusResponse> => fetchApi('/library/scan/status'),

  // ─── Devices ────────────────────────────────────────────────
  getDevices: (): Promise<DevicesResponse> => fetchApi('/devices'),
  discoverDevices: (): Promise<DevicesResponse> => fetchApi('/devices/discover'),
  getDeviceStatus: (id: string): Promise<DeviceStatusResponse> => fetchApi(`/devices/${id}/status`),
  devicePlay: (
    id: string,
    streamUrl: string,
    metadata?: Record<string, unknown>,
    trackId?: string,
  ): Promise<OkResponse> =>
    fetchApi(`/devices/${id}/play`, {
      method: 'POST',
      body: JSON.stringify({ streamUrl, metadata, trackId }),
    }),
  deviceSetNext: (
    id: string,
    streamUrl: string,
    metadata?: Record<string, unknown>,
  ): Promise<OkResponse> =>
    fetchApi(`/devices/${id}/set-next`, {
      method: 'POST',
      body: JSON.stringify({ streamUrl, metadata }),
    }),
  devicePause: (id: string): Promise<OkResponse> =>
    fetchApi(`/devices/${id}/pause`, { method: 'POST' }),
  deviceResume: (id: string): Promise<OkResponse> =>
    fetchApi(`/devices/${id}/resume`, { method: 'POST' }),
  deviceStop: (id: string): Promise<OkResponse> =>
    fetchApi(`/devices/${id}/stop`, { method: 'POST' }),
  deviceVolume: (id: string, volume: number): Promise<OkResponse> =>
    fetchApi(`/devices/${id}/volume`, { method: 'POST', body: JSON.stringify({ volume }) }),

  // ─── Auth ───────────────────────────────────────────────────
  getSetupStatus: (): Promise<ApiResponse<SetupStatus>> => fetchApi('/auth/setup-status'),
  register: (
    username: string,
    password: string,
    setupCode: string,
  ): Promise<ApiResponse<AuthResult>> =>
    fetchApi('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, setupCode }),
    }),
  login: (username: string, password: string): Promise<ApiResponse<AuthResult>> =>
    fetchApi('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  logout: (): Promise<OkResponse> => fetchApi('/auth/logout', { method: 'POST' }),
  getMe: (): Promise<ApiResponse<UserAccount | null>> => fetchApi('/auth/me'),
  /** Sliding renewal of the current session's token (V08.4). */
  refreshSession: (): Promise<ApiResponse<{ token: string; expiresAt: number }>> =>
    fetchApi('/auth/refresh', { method: 'POST' }),
  /** Admin: redacted diagnostics document (versions, scan and playback state, recent warnings). */
  getDiagnostics: (): Promise<ApiResponse<Record<string, unknown>>> =>
    fetchApi('/health/diagnostics'),
  getSessions: (): Promise<ApiResponse<SessionInfo[]>> => fetchApi('/auth/sessions'),
  getApiKeys: (): Promise<ApiResponse<ApiKeyInfo[]>> => fetchApi('/auth/api-keys'),
  createApiKey: (name: string): Promise<ApiResponse<ApiKeyInfo & { key: string }>> =>
    fetchApi('/auth/api-keys', { method: 'POST', body: JSON.stringify({ name }) }),
  revokeApiKey: (id: string): Promise<ApiResponse<{ ok: boolean }>> =>
    fetchApi(`/auth/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  revokeSession: (id: string): Promise<ApiResponse<{ ok: boolean; current: boolean }>> =>
    fetchApi(`/auth/sessions/${id}`, { method: 'DELETE' }),
  revokeOtherSessions: (): Promise<ApiResponse<{ revoked: number }>> =>
    fetchApi('/auth/sessions/revoke-others', { method: 'POST' }),
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ): Promise<ApiResponse<{ ok: boolean; revokedSessions: number }>> =>
    fetchApi('/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // ─── Users (admin) ──────────────────────────────────────────
  getUsers: (): Promise<ApiResponse<UserAccount[]>> => fetchApi('/auth/users'),
  createUser: (
    username: string,
    password: string,
    role?: string,
  ): Promise<ApiResponse<UserAccount>> =>
    fetchApi('/auth/users/create', {
      method: 'POST',
      body: JSON.stringify({ username, password, role }),
    }),
  deleteUser: (id: string): Promise<OkResponse> =>
    fetchApi(`/auth/users/${id}`, { method: 'DELETE' }),
  resetUserPassword: (
    id: string,
    password: string,
  ): Promise<ApiResponse<{ ok: boolean; revokedSessions: number }>> =>
    fetchApi(`/auth/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  revokeUserSessions: (id: string): Promise<ApiResponse<{ revoked: number }>> =>
    fetchApi(`/auth/users/${id}/revoke-sessions`, { method: 'POST' }),

  // ─── Playback (server-authoritative session, V03) ──────────
  getNowPlaying: (): Promise<PlaybackStateResponse> => fetchApi('/playback/now-playing'),
  // ── Zones (V10): a room with its own queue, transport and volume ──
  getZones: (): Promise<ApiResponse<ZoneOverview[]>> => fetchApi('/playback/zones'),

  // ── Audio path and transitions (V11) ──
  getOutputCapabilities: (refresh = false): Promise<ApiResponse<OutputCapabilities[]>> =>
    fetchApi(`/playback/outputs${refresh ? '?refresh=1' : ''}`),
  /** What one output can do; the player uses it to offer seek only where it works. */
  getOutputCapability: (deviceId: string): Promise<ApiResponse<OutputCapabilities>> =>
    fetchApi(`/playback/outputs/${encodeURIComponent(deviceId)}`),
  getAudioPath: (): Promise<ApiResponse<AudioPath>> => fetchApi('/playback/audio-path'),
  getTransitions: (deviceId?: string, limit = 50): Promise<ApiResponse<TransitionRecord[]>> =>
    fetchApi(
      `/playback/transitions?limit=${limit}${deviceId ? `&deviceId=${encodeURIComponent(deviceId)}` : ''}`,
    ),
  /** Report a boundary this tab made; an observation, never a gapless verdict. */
  reportTransition: (body: {
    fromTrackId: string | null;
    toTrackId: string | null;
    gapMs: number;
    how: 'preloaded' | 'reloaded';
  }): Promise<ApiResponse<{ id: number | null }>> =>
    fetchApi('/playback/transitions', { method: 'POST', body: JSON.stringify(body) }),
  measureTransition: (
    id: number,
    body: { gapMs: number; method: string; note?: string },
  ): Promise<ApiResponse<TransitionRecord>> =>
    fetchApi(`/playback/transitions/${id}/measurement`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createZone: (name: string, deviceId: string): Promise<ApiResponse<ZoneSummary>> =>
    fetchApi('/playback/zones', { method: 'POST', body: JSON.stringify({ name, deviceId }) }),
  renameZone: (id: string, name: string): Promise<ApiResponse<ZoneSummary>> =>
    fetchApi(`/playback/zones/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  setZoneLeveling: (
    id: string,
    leveling: ZoneLeveling,
  ): Promise<ApiResponse<{ zoneId: string; leveling: ZoneLeveling }>> =>
    fetchApi(`/playback/zones/${id}/leveling`, {
      method: 'PUT',
      body: JSON.stringify({ leveling }),
    }),
  deleteZone: (id: string): Promise<ApiResponse<{ ok: boolean }>> =>
    fetchApi(`/playback/zones/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getQueue: (): Promise<PlaybackQueueResponse> => fetchApi('/playback/queue'),
  getPlaybackSession: (): Promise<PlaybackSnapshotResponse> => fetchApi('/playback/session'),
  getPlaybackCapabilities: (): Promise<ApiResponse<SourceCapabilities[]>> =>
    fetchApi('/playback/capabilities'),
  addToQueue: (
    track: Partial<Track> | object,
    options: QueueCommandOptions = {},
  ): Promise<PlaybackSnapshotResponse> =>
    fetchApi('/playback/queue/add', {
      method: 'POST',
      body: JSON.stringify({ track, ...options }),
    }),
  /**
   * Put one or more tracks in the queue without replacing it (R01.1).
   * `next` lands straight behind what is playing; `end` appends.
   */
  insertIntoQueue: (
    tracks: object[],
    position: 'next' | 'end',
    options: QueueCommandOptions = {},
  ): Promise<PlaybackSnapshotResponse> =>
    fetchApi('/playback/queue/add', {
      method: 'POST',
      body: JSON.stringify({ tracks, position, ...options }),
    }),
  /**
   * Jump inside the current track (R01.1). A speaker without Seek answers
   * 409 `SeekUnsupported`; one that refuses answers 502 `SeekFailed`.
   */
  seekPlayback: (
    position: number,
    options: QueueCommandOptions = {},
  ): Promise<PlaybackSnapshotResponse> =>
    fetchApi('/playback/seek', {
      method: 'POST',
      body: JSON.stringify({ position, ...options }),
    }),
  // Replace the household queue and make startIndex current. For external
  // local devices the server then drives playback itself (auto-advance from
  // the NAS), so the album keeps playing when this client sleeps.
  setServerQueue: (
    tracks: object[],
    startIndex: number,
    deviceId: string,
    shuffle: boolean,
    repeat: 'off' | 'all' | 'one',
    options: QueueCommandOptions & { play?: boolean } = {},
  ): Promise<PlaybackSnapshotResponse> =>
    fetchApi('/playback/queue/set', {
      method: 'POST',
      body: JSON.stringify({ tracks, startIndex, deviceId, shuffle, repeat, ...options }),
    }),
  /** Home as an overview (R08.2): continue, new, genres, today's mix. */
  getHome: (): Promise<ApiResponse<HomeData>> => fetchApi('/home'),

  // ─── Radio (R08.1) ──────────────────────────────────────────
  getRadio: (): Promise<ApiResponse<RadioState>> => fetchApi('/playback/radio'),
  setRadioEnabled: (enabled: boolean): Promise<ApiResponse<RadioState>> =>
    fetchApi('/playback/radio', { method: 'POST', body: JSON.stringify({ enabled }) }),
  startRadio: (seed: {
    type: RadioSeedType;
    id: string;
  }): Promise<ApiResponse<{ radio: RadioState; tracks: Array<LibraryTrack & { why: string }> }>> =>
    fetchApi('/playback/radio/start', { method: 'POST', body: JSON.stringify({ seed }) }),

  /** Move the music of this tab's room to another room (R09.2). */
  transferZone: (toZoneId: string): Promise<ApiResponse<ZoneTransferResult>> =>
    fetchApi('/playback/transfer', { method: 'POST', body: JSON.stringify({ toZoneId }) }),

  /** Let another Sonos room play along with this one, in sync (R09.1). */
  groupZone: (memberZoneId: string): Promise<ApiResponse<ZoneGroupInfo>> =>
    fetchApi('/playback/group', { method: 'POST', body: JSON.stringify({ memberZoneId }) }),
  ungroupZone: (memberZoneId: string): Promise<ApiResponse<ZoneGroupInfo>> =>
    fetchApi('/playback/ungroup', { method: 'POST', body: JSON.stringify({ memberZoneId }) }),

  // ─── Sleep timer (E01) ──────────────────────────────────────
  // Per room, and run by the server: it fires with this tab closed.
  /** Conversions for speakers and their cost (R10.1 trial, admin). */
  getTranscodes: (): Promise<ApiResponse<{ active: TranscodeRun[]; recent: TranscodeRun[] }>> =>
    fetchApi('/playback/transcodes'),
  getSleepTimer: (): Promise<ApiResponse<SleepTimer | null>> => fetchApi('/playback/sleep'),
  setSleepTimer: (
    mode: SleepTimer['mode'],
    minutes?: number,
  ): Promise<ApiResponse<SleepTimer, ApiMeta & { note?: string }>> =>
    fetchApi('/playback/sleep', { method: 'POST', body: JSON.stringify({ mode, minutes }) }),
  cancelSleepTimer: (): Promise<ApiResponse<{ ok: true; cancelled: boolean }>> =>
    fetchApi('/playback/sleep', { method: 'DELETE' }),
  clearQueue: (options: QueueCommandOptions = {}): Promise<PlaybackSnapshotResponse> =>
    fetchApi('/playback/queue/clear', { method: 'POST', body: JSON.stringify(options) }),
  removeFromQueue: (
    itemId: string,
    options: QueueCommandOptions = {},
  ): Promise<PlaybackSnapshotResponse> =>
    fetchApi('/playback/queue/remove', {
      method: 'POST',
      body: JSON.stringify({ itemId, ...options }),
    }),
  moveInQueue: (
    itemId: string,
    to: number,
    options: QueueCommandOptions = {},
  ): Promise<PlaybackSnapshotResponse> =>
    fetchApi('/playback/queue/move', {
      method: 'POST',
      body: JSON.stringify({ itemId, to, ...options }),
    }),
  playQueueItem: (
    itemId: string,
    deviceId?: string,
    options: QueueCommandOptions = {},
  ): Promise<PlaybackSnapshotResponse> =>
    fetchApi('/playback/queue/play', {
      method: 'POST',
      body: JSON.stringify({ itemId, deviceId, ...options }),
    }),
  playbackNext: (options: QueueCommandOptions = {}): Promise<PlaybackSnapshotResponse> =>
    fetchApi('/playback/next', { method: 'POST', body: JSON.stringify(options) }),
  playbackPrevious: (options: QueueCommandOptions = {}): Promise<PlaybackSnapshotResponse> =>
    fetchApi('/playback/previous', { method: 'POST', body: JSON.stringify(options) }),
  play: (
    track: Partial<Track> | object,
    deviceId?: string,
    itemId?: string,
  ): Promise<PlaybackStateResponse> =>
    fetchApi('/playback/play', {
      method: 'POST',
      body: JSON.stringify({ track, deviceId, itemId }),
    }),
  pause: (): Promise<PlaybackStateResponse> => fetchApi('/playback/pause', { method: 'POST' }),
  stop: (): Promise<PlaybackStateResponse> => fetchApi('/playback/stop', { method: 'POST' }),
  setVolume: (volume: number): Promise<PlaybackStateResponse> =>
    fetchApi('/playback/volume', { method: 'POST', body: JSON.stringify({ volume }) }),
  setShuffle: (shuffle: boolean): Promise<PlaybackStateResponse> =>
    fetchApi('/playback/shuffle', { method: 'POST', body: JSON.stringify({ shuffle }) }),
  setRepeat: (repeat: 'off' | 'all' | 'one'): Promise<PlaybackStateResponse> =>
    fetchApi('/playback/repeat', { method: 'POST', body: JSON.stringify({ repeat }) }),

  // ─── History & Favorites ───────────────────────────────────
  /**
   * V05: a browser that plays audio itself confirms every few seconds that
   * it is still playing. The server measures listened time from these
   * confirmations; history and scrobbles follow from that, not from "play
   * was pressed".
   */
  reportProgress: (itemId: string | null, position: number): Promise<ApiResponse<unknown>> =>
    fetchApi('/playback/progress', {
      method: 'POST',
      body: JSON.stringify({ itemId, position }),
    }),
  getHistoryStats: (days: number): Promise<ApiResponse<HistoryStats>> =>
    fetchApi(`/history/stats?days=${days}`),
  getRecentAlbums: (): Promise<ApiResponse<RecentAlbum[]>> => fetchApi('/history/recent'),
  getTopArtists: (): Promise<ApiResponse<TopArtist[]>> => fetchApi('/history/top-artists'),
  getHistoryTracks: (page = 1, limit = 50): Promise<PaginatedResponse<HistoryEntry>> =>
    fetchApi(`/history/tracks?page=${page}&limit=${limit}`),
  getFavoriteTracks: (): Promise<ApiResponse<FavoriteTrack[]>> =>
    fetchApi('/history/favorites/tracks'),
  toggleFavorite: (
    itemType: FavoriteType,
    itemId: string,
  ): Promise<ApiResponse<{ favorited: boolean }>> =>
    fetchApi('/history/favorites', {
      method: 'POST',
      body: JSON.stringify({ itemType, itemId }),
    }),
  // Track favorites use the dedicated enriched endpoint above; the generic
  // route returns raw favorite rows for `track` and is therefore intentionally
  // limited to the entity types it actually hydrates.
  getFavorites: <T extends Exclude<FavoriteType, 'track'>>(
    type: T,
  ): Promise<ApiResponse<FavoriteResponseMap[T][]>> => fetchApi(`/history/favorites?type=${type}`),
  /** Every favourite id of one type: fills the hearts of a whole list (R06.3). */
  getFavoriteIds: (type: 'track' | 'album' | 'artist'): Promise<ApiResponse<string[]>> =>
    fetchApi(`/history/favorites/ids?type=${type}`),
  checkFavorite: (type: FavoriteType, id: string): Promise<ApiResponse<{ favorited: boolean }>> =>
    fetchApi(`/history/favorites/check?type=${type}&id=${id}`),

  // ─── Spotify Connect ────────────────────────────────────────
  // Short-lived access token for the browser Web Playback SDK.
  spotifyToken: (): Promise<ApiResponse<SpotifyToken>> => fetchApi('/providers/spotify/token'),
  spotifyConnectDevices: (): Promise<ApiResponse<SpotifyConnectDevice[]>> =>
    fetchApi('/providers/spotify/connect/devices'),
  spotifyConnectState: (): Promise<ApiResponse<SpotifyPlaybackState | null>> =>
    fetchApi('/providers/spotify/connect/state'),
  spotifyConnectPlay: (trackUri: string, deviceId?: string): Promise<OkResponse> =>
    fetchApi('/providers/spotify/connect/play', {
      method: 'POST',
      body: JSON.stringify({ trackUri, deviceId }),
    }),
  // Play a whole context (album/playlist) starting at offsetUri. Spotify then
  // advances tracks natively on the target device — playback continues even
  // when no AudioServer client is awake.
  spotifyConnectPlayContext: (
    contextUri: string,
    deviceId?: string,
    offsetUri?: string,
  ): Promise<OkResponse> =>
    fetchApi('/providers/spotify/connect/play', {
      method: 'POST',
      body: JSON.stringify({
        contextUri,
        deviceId,
        offset: offsetUri ? { uri: offsetUri } : undefined,
      }),
    }),
  spotifyConnectPause: (deviceId?: string): Promise<OkResponse> =>
    fetchApi('/providers/spotify/connect/pause', {
      method: 'POST',
      body: JSON.stringify({ deviceId }),
    }),
  spotifyConnectResume: (deviceId?: string): Promise<OkResponse> =>
    fetchApi('/providers/spotify/connect/resume', {
      method: 'POST',
      body: JSON.stringify({ deviceId }),
    }),
  spotifyConnectNext: (deviceId?: string): Promise<OkResponse> =>
    fetchApi('/providers/spotify/connect/next', {
      method: 'POST',
      body: JSON.stringify({ deviceId }),
    }),
  spotifyConnectPrevious: (deviceId?: string): Promise<OkResponse> =>
    fetchApi('/providers/spotify/connect/previous', {
      method: 'POST',
      body: JSON.stringify({ deviceId }),
    }),
  spotifyConnectVolume: (volume: number, deviceId?: string): Promise<OkResponse> =>
    fetchApi('/providers/spotify/connect/volume', {
      method: 'POST',
      body: JSON.stringify({ volume, deviceId }),
    }),

  // ─── Librespot ──────────────────────────────────────────────
  librespotStatus: (): Promise<ApiResponse<LibrespotStatus>> => fetchApi('/librespot/status'),
  librespotStart: (username: string, password: string): Promise<ApiResponse<{ started: true }>> =>
    fetchApi('/librespot/start', { method: 'POST', body: JSON.stringify({ username, password }) }),
  librespotStop: (): Promise<ApiResponse<{ stopped: true }>> =>
    fetchApi('/librespot/stop', { method: 'POST' }),
  librespotPlayToDevice: (trackUri: string, deviceId: string): Promise<ApiResponse<{ ok: true }>> =>
    fetchApi('/librespot/play-to-device', {
      method: 'POST',
      body: JSON.stringify({ trackUri, deviceId }),
    }),

  // ─── Playlists ──────────────────────────────────────────────
  getPlaylists: (): Promise<ApiResponse<StoredPlaylist[]>> => fetchApi('/playlists'),
  getPlaylist: (id: string): Promise<ApiResponse<StoredPlaylist>> => fetchApi(`/playlists/${id}`),
  createPlaylist: (name: string, description?: string): Promise<ApiResponse<StoredPlaylist>> =>
    fetchApi('/playlists', { method: 'POST', body: JSON.stringify({ name, description }) }),
  updatePlaylist: (
    id: string,
    data: { name?: string; description?: string },
  ): Promise<ApiResponse<StoredPlaylist>> =>
    fetchApi(`/playlists/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deletePlaylist: (id: string): Promise<OkResponse> =>
    fetchApi(`/playlists/${id}`, { method: 'DELETE' }),
  getPlaylistTracks: (id: string): Promise<ApiResponse<PlaylistItem[], PlaylistItemsMeta>> =>
    fetchApi(`/playlists/${id}/tracks`),
  /**
   * Add a track (V12.1). A local id needs nothing else — the server reads the
   * library itself. An external track (Qobuz, radio) has no local row, so its
   * title and artist travel with it and become the item's snapshot.
   */
  addToPlaylist: (
    playlistId: string,
    track: string | AddPlaylistItem,
  ): Promise<ApiResponse<{ ok: true; itemId: string; trackCount: number }>> =>
    fetchApi(`/playlists/${playlistId}/tracks`, {
      method: 'POST',
      body: JSON.stringify(typeof track === 'string' ? { trackId: track } : track),
    }),
  /**
   * Add a list in order, in one request (R01.3, "save the queue"). Each entry
   * has the single-add shape (V12.1): a local id alone, an external one with
   * its title and artist. What the server refuses comes back in `skippedItems`.
   */
  addItemsToPlaylist: (
    playlistId: string,
    items: AddPlaylistItem[],
  ): Promise<
    ApiResponse<{
      ok: true;
      trackCount: number;
      added: number;
      skipped: number;
      skippedItems: Array<{ trackId: string; reason: string }>;
    }>
  > =>
    fetchApi(`/playlists/${playlistId}/tracks`, {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  /** `itemId` removes exactly one item; a track id removes the first with that track. */
  removeFromPlaylist: (
    playlistId: string,
    itemId: string,
  ): Promise<ApiResponse<{ ok: true; trackCount: number }>> =>
    fetchApi(`/playlists/${playlistId}/tracks/${itemId}`, { method: 'DELETE' }),
  reorderPlaylist: (playlistId: string, itemIds: string[]): Promise<OkResponse> =>
    fetchApi(`/playlists/${playlistId}/reorder`, {
      method: 'POST',
      body: JSON.stringify({ itemIds }),
    }),
  exportPlaylist: (playlistId: string): string => `${API_BASE}/playlists/${playlistId}/export`,
  importPlaylist: (
    name: string,
    content: string,
  ): Promise<ApiResponse<StoredPlaylist, PlaylistImportMeta>> =>
    fetchApi('/playlists/import', { method: 'POST', body: JSON.stringify({ name, content }) }),

  // ─── Recently added ─────────────────────────────────────────
  getRecentlyAdded: (limit = 20): Promise<ApiResponse<LibraryAlbum[]>> =>
    fetchApi(`/library/albums/recent?limit=${limit}`),

  // ─── Genres ─────────────────────────────────────────────────
  getGenres: (): Promise<
    ApiResponse<Array<{ genre: string; albumCount: number; trackCount: number }>>
  > => fetchApi('/library/genres'),
  getGenreAlbums: (genre: string, page = 1, limit = 50): Promise<PaginatedResponse<LibraryAlbum>> =>
    fetchApi(`/library/genres/${encodeURIComponent(genre)}/albums?page=${page}&limit=${limit}`),

  // ─── Smart Playlists ────────────────────────────────────────
  getSmartPlaylists: (): Promise<ApiResponse<SmartPlaylist[]>> => fetchApi('/smart-playlists'),
  createSmartPlaylist: (name: string, rules: unknown[]): Promise<ApiResponse<SmartPlaylist>> =>
    fetchApi('/smart-playlists', { method: 'POST', body: JSON.stringify({ name, rules }) }),
  getSmartPlaylistTracks: (id: string): Promise<ApiResponse<LibraryTrack[]>> =>
    fetchApi(`/smart-playlists/${id}/tracks`),
  updateSmartPlaylist: (
    id: string,
    data: { name?: string; rules?: unknown[] },
  ): Promise<ApiResponse<SmartPlaylist>> =>
    fetchApi(`/smart-playlists/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  /** A smart playlist from a Focus question (R05.3). */
  createSmartPlaylistFromFocus: (
    name: string,
    definition: SmartDefinition,
  ): Promise<ApiResponse<SmartPlaylist>> =>
    fetchApi('/smart-playlists', { method: 'POST', body: JSON.stringify({ name, definition }) }),
  setSmartPlaylistDefinition: (
    id: string,
    definition: SmartDefinition,
  ): Promise<ApiResponse<SmartPlaylist>> =>
    fetchApi(`/smart-playlists/${id}`, { method: 'PATCH', body: JSON.stringify({ definition }) }),

  // ─── Tags (R06) ─────────────────────────────────────────────
  getTags: (): Promise<ApiResponse<Tag[]>> => fetchApi('/tags'),
  getTag: (id: string): Promise<ApiResponse<TagDetail>> => fetchApi(`/tags/${id}`),
  getTagTracks: (id: string): Promise<ApiResponse<LibraryTrack[]>> =>
    fetchApi(`/tags/${id}/tracks`),
  getTagsOn: (type: TagItemType, id: string): Promise<ApiResponse<Tag[]>> =>
    fetchApi(`/tags/on/${type}/${encodeURIComponent(id)}`),
  createTag: (name: string, shared = false): Promise<ApiResponse<Tag>> =>
    fetchApi('/tags', { method: 'POST', body: JSON.stringify({ name, shared }) }),
  updateTag: (
    id: string,
    changes: { name?: string; shared?: boolean },
  ): Promise<ApiResponse<Tag>> =>
    fetchApi(`/tags/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  deleteTag: (id: string): Promise<OkResponse> => fetchApi(`/tags/${id}`, { method: 'DELETE' }),
  addTagItem: (id: string, itemType: TagItemType, itemId: string): Promise<ApiResponse<Tag>> =>
    fetchApi(`/tags/${id}/items`, { method: 'POST', body: JSON.stringify({ itemType, itemId }) }),
  removeTagItem: (id: string, itemType: TagItemType, itemId: string): Promise<ApiResponse<Tag>> =>
    fetchApi(`/tags/${id}/items/${itemType}/${encodeURIComponent(itemId)}`, { method: 'DELETE' }),

  // ─── Ratings (R06.4) ────────────────────────────────────────
  getRatings: (type: 'track' | 'album'): Promise<ApiResponse<Record<string, number>>> =>
    fetchApi(`/ratings?type=${type}`),
  setRating: (
    itemType: 'track' | 'album',
    itemId: string,
    rating: number | null,
  ): Promise<ApiResponse<{ itemType: string; itemId: string; rating: number | null }>> =>
    fetchApi('/ratings', { method: 'PUT', body: JSON.stringify({ itemType, itemId, rating }) }),

  // ─── Bookmarks (R05.3) ──────────────────────────────────────
  getBookmarks: (): Promise<ApiResponse<Bookmark[]>> => fetchApi('/bookmarks'),
  createBookmark: (name: string, path: string, query: string): Promise<ApiResponse<Bookmark>> =>
    fetchApi('/bookmarks', { method: 'POST', body: JSON.stringify({ name, path, query }) }),
  deleteBookmark: (id: string): Promise<OkResponse> =>
    fetchApi(`/bookmarks/${id}`, { method: 'DELETE' }),

  deleteSmartPlaylist: (id: string): Promise<OkResponse> =>
    fetchApi(`/smart-playlists/${id}`, { method: 'DELETE' }),

  // ─── Health ─────────────────────────────────────────────────
  getHealth: (): Promise<HealthResponse> => fetchApi('/health'),

  // ─── Providers ──────────────────────────────────────────────
  getProviderStatus: (): Promise<ApiResponse<ProviderStatuses>> => fetchApi('/providers/status'),
  providerSearch: (q: string, options: SearchFilters = {}): Promise<ProviderSearchResponse> =>
    fetchApi(`/providers/search?${searchQuery(q, options)}`),
  /** `basic`: Spotify with the playback scopes only, when it refused the playlist ones. */
  providerAuthInit: (
    provider: string,
    redirectUri: string,
    basic?: boolean,
  ): Promise<ApiResponse<{ authUrl: string }>> =>
    fetchApi(`/providers/${provider}/auth/init`, {
      method: 'POST',
      body: JSON.stringify(basic ? { redirectUri, basic } : { redirectUri }),
    }),
  providerAuthCallback: (
    provider: string,
    code: string,
    redirectUri: string,
    /** The `state` the provider sent back: proves it is this admin's own Connect click. */
    state?: string,
  ): Promise<ApiResponse<ProviderAuthResult>> =>
    fetchApi(`/providers/${provider}/auth/callback`, {
      method: 'POST',
      body: JSON.stringify({ code, redirectUri, state }),
    }),
  providerAuthLogout: (
    provider: string,
  ): Promise<ApiResponse<ProviderAuthResult | ProviderStatuses['qobuz']>> =>
    fetchApi(`/providers/${provider}/auth/logout`, { method: 'POST' }),
  qobuzLogin: (
    username: string,
    password: string,
  ): Promise<ApiResponse<ProviderStatuses['qobuz']>> =>
    fetchApi('/providers/qobuz/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  // ─── Tidal/Spotify/Qobuz ────────────────────────────────────
  getTidalAlbum: (id: string): Promise<ApiResponse<Album | null>> =>
    fetchApi(`/providers/tidal/albums/${id}`),
  getTidalAlbumTracks: (id: string): Promise<ApiResponse<Track[]>> =>
    fetchApi(`/providers/tidal/albums/${id}/tracks`),
  getTidalStreamUrl: (trackId: string): Promise<ApiResponse<never>> =>
    fetchApi(`/providers/tidal/tracks/${trackId}/stream`),
  getTidalPlaylists: (): Promise<ApiResponse<StoredPlaylist[]>> =>
    fetchApi('/providers/tidal/playlists'),
  getTidalPlaylistTracks: (id: string): Promise<ApiResponse<Track[]>> =>
    fetchApi(`/providers/tidal/playlists/${id}/tracks`),
  getTidalFavoriteAlbums: (): Promise<ApiResponse<Album[]>> =>
    fetchApi('/providers/tidal/favorites/albums'),
  getTidalFavoriteTracks: (): Promise<ApiResponse<Track[]>> =>
    fetchApi('/providers/tidal/favorites/tracks'),
  getTidalFavoriteArtists: (): Promise<ApiResponse<Artist[]>> =>
    fetchApi('/providers/tidal/favorites/artists'),
  getSpotifyAlbum: (id: string): Promise<ApiResponse<Album | null>> =>
    fetchApi(`/providers/spotify/albums/${id}`),
  getSpotifyAlbumTracks: (id: string): Promise<ApiResponse<Track[]>> =>
    fetchApi(`/providers/spotify/albums/${id}/tracks`),
  /** A command for a room by id; when Spotify plays there, it goes to Spotify. */
  roomCommand: (
    room: string,
    action: 'pause' | 'resume' | 'next' | 'previous' | 'stop',
  ): Promise<ApiResponse<unknown>> =>
    fetchApi(`/control/${action}`, { method: 'POST', body: JSON.stringify({ room }) }),
  /** A Spotify album on a room's speaker, starting at one of its tracks. */
  playSpotifyAlbumInRoom: (
    room: string,
    album: string,
    startTrack?: string,
  ): Promise<ApiResponse<{ room: string; playing: string; speaker: string }>> =>
    fetchApi('/control/play', {
      method: 'POST',
      body: JSON.stringify({ room, album, startTrack, source: 'spotify' }),
    }),
  /** Spotify on a room's speaker through Spotify Connect (the server picks the device). */
  playSpotifyInRoom: (
    room: string,
    playlist: string,
    shuffle = false,
  ): Promise<ApiResponse<{ room: string; playing: string; speaker: string }>> =>
    fetchApi('/control/play', {
      method: 'POST',
      body: JSON.stringify({ room, playlist, shuffle, source: 'spotify' }),
    }),
  getSpotifyPlaylists: (): Promise<ApiResponse<StoredPlaylist[]>> =>
    fetchApi('/providers/spotify/playlists'),
  getSpotifyPlaylistTracks: (id: string): Promise<ApiResponse<Track[]>> =>
    fetchApi(`/providers/spotify/playlists/${encodeURIComponent(id)}/tracks`),
  /** R07.1: which of these Qobuz albums are in the library (ids as `qobuz:…`). */
  getQobuzLibraryState: (ids: string[]): Promise<ApiResponse<string[]>> =>
    fetchApi(`/library/qobuz/in-library?ids=${ids.map(encodeURIComponent).join(',')}`),
  addQobuzAlbumToLibrary: (
    id: string,
  ): Promise<
    ApiResponse<{ albumId: string; title: string; artistName: string; trackCount: number }>
  > =>
    fetchApi(`/library/qobuz/albums/${encodeURIComponent(id.replace(/^qobuz:/, ''))}`, {
      method: 'POST',
    }),
  addQobuzTrackToLibrary: (
    id: string,
  ): Promise<
    ApiResponse<{ albumId: string; title: string; artistName: string; trackCount: number }>
  > =>
    fetchApi(`/library/qobuz/tracks/${encodeURIComponent(id.replace(/^qobuz:/, ''))}`, {
      method: 'POST',
    }),
  getSpotifyLibraryState: (ids: string[]): Promise<ApiResponse<string[]>> =>
    fetchApi(`/library/spotify/in-library?ids=${ids.map(encodeURIComponent).join(',')}`),
  addSpotifyAlbumToLibrary: (
    id: string,
  ): Promise<
    ApiResponse<{ albumId: string; title: string; artistName: string; trackCount: number }>
  > =>
    fetchApi(`/library/spotify/albums/${encodeURIComponent(id.replace(/^spotify:/, ''))}`, {
      method: 'POST',
    }),
  /** Takes an added Qobuz or Spotify album out of the library. */
  removeQobuzAlbumFromLibrary: (albumId: string): Promise<OkResponse> =>
    fetchApi(`/library/albums/${encodeURIComponent(albumId)}`, { method: 'DELETE' }),
  getQobuzSync: (): Promise<ApiResponse<QobuzSyncStatus>> => fetchApi('/library/qobuz/sync'),
  runQobuzSync: (): Promise<ApiResponse<QobuzSyncStatus>> =>
    fetchApi('/library/qobuz/sync', { method: 'POST' }),
  decideQobuzRemoval: (
    albumId: string,
    decision: 'remove' | 'keep',
  ): Promise<ApiResponse<QobuzSyncStatus>> =>
    fetchApi(`/library/qobuz/sync/${encodeURIComponent(albumId)}`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    }),
  getQobuzAlbum: (id: string): Promise<ApiResponse<Album | null>> =>
    fetchApi(`/providers/qobuz/albums/${id}`),
  getQobuzAlbumTracks: (id: string): Promise<ApiResponse<Track[]>> =>
    fetchApi(`/providers/qobuz/albums/${id}/tracks`),
  getQobuzStreamUrl: (trackId: string): Promise<ApiResponse<QobuzStreamInfo>> =>
    fetchApi(`/providers/qobuz/tracks/${trackId}/stream`),

  // ─── Radio ──────────────────────────────────────────────────
  getRadioFeatured: (): Promise<ApiResponse<RadioStation[]>> => fetchApi('/radio/featured'),
  searchRadio: (q: string, country = 'NL', tag?: string): Promise<ApiResponse<RadioStation[]>> => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (country) params.set('country', country);
    if (tag) params.set('tag', tag);
    return fetchApi(`/radio/search?${params}`);
  },
  getRadioStation: (uuid: string): Promise<ApiResponse<RadioStation>> =>
    fetchApi(`/radio/stations/${uuid}`),
  getRadioStream: (uuid: string): Promise<ApiResponse<RadioStreamInfo>> =>
    fetchApi(`/radio/stations/${uuid}/stream`),
  cacheRadioStation: (station: RadioStation | Record<string, unknown>): Promise<OkResponse> =>
    fetchApi('/radio/stations/cache', { method: 'POST', body: JSON.stringify(station) }),

  // ─── Lyrics ─────────────────────────────────────────────────
  getLyrics: (trackId: string): Promise<ApiResponse<LyricsResult>> =>
    fetchApi(`/library/tracks/${trackId}/lyrics`),

  // ─── Scrobbling ─────────────────────────────────────────────
  getScrobbleConfig: (): Promise<ApiResponse<ScrobbleConfig>> => fetchApi('/scrobble/config'),
  getLastfmAuthUrl: (): Promise<ApiResponse<LastfmAuthUrl>> =>
    fetchApi('/scrobble/lastfm/auth-url'),
  authenticateLastfm: (
    token: string,
  ): Promise<ApiResponse<{ username: string; authenticated: true }>> =>
    fetchApi('/scrobble/lastfm/auth', { method: 'POST', body: JSON.stringify({ token }) }),
  disconnectLastfm: (): Promise<OkResponse> =>
    fetchApi('/scrobble/lastfm/disconnect', { method: 'POST' }),
  authenticateListenbrainz: (token: string): Promise<ApiResponse<{ authenticated: true }>> =>
    fetchApi('/scrobble/listenbrainz/auth', { method: 'POST', body: JSON.stringify({ token }) }),
  disconnectListenbrainz: (): Promise<OkResponse> =>
    fetchApi('/scrobble/listenbrainz/disconnect', { method: 'POST' }),

  // ─── ListenBrainz read API (stats / discovery) ──────────────
  listenbrainzStatus: (): Promise<ApiResponse<{ configured: boolean }>> =>
    fetchApi('/listenbrainz/status'),
  listenbrainzStats: (range = 'month'): Promise<ApiResponse<ListenBrainzStats>> =>
    fetchApi(`/listenbrainz/stats?range=${encodeURIComponent(range)}`),
  listenbrainzDiscover: (): Promise<ApiResponse<ListenBrainzDiscover>> =>
    fetchApi('/listenbrainz/discover'),

  // ─── Recommendations (V12.2) ────────────────────────────────
  // A mix from this server alone; no external account involved.
  getRecommendationMix: (limit = 25): Promise<ApiResponse<MixItem[], MixMeta>> =>
    fetchApi(`/recommendations/mix?limit=${limit}`),
  getRecommendationSettings: (): Promise<ApiResponse<RecommendationSettings>> =>
    fetchApi('/recommendations/settings'),
  /** Keep a generated mix as an ordinary playlist (V12.4). */
  saveRecommendationMix: (
    name: string,
    trackIds: string[],
  ): Promise<ApiResponse<StoredPlaylist, ApiMeta & { saved: number; skipped: number }>> =>
    fetchApi('/recommendations/mix/save', {
      method: 'POST',
      body: JSON.stringify({ name, trackIds }),
    }),
  updateRecommendationSettings: (
    updates: Partial<RecommendationSettings>,
  ): Promise<ApiResponse<RecommendationSettings>> =>
    fetchApi('/recommendations/settings', { method: 'PATCH', body: JSON.stringify(updates) }),

  // ─── Album identification (R03.3) ───────────────────────────
  // Only unambiguous matches are linked by the job; the rest come back here
  // as a question, because a wrong id would travel into every page built on it.
  identifyAlbums: (): Promise<ApiResponse<IdentifyStatus>> =>
    fetchApi('/library/identify', { method: 'POST' }),
  getIdentifyStatus: (): Promise<ApiResponse<IdentifyStatus>> =>
    fetchApi('/library/identify/status'),
  getDoubtfulAlbums: (): Promise<ApiResponse<DoubtfulAlbum[]>> =>
    fetchApi('/library/identify/doubtful'),
  chooseAlbumIdentity: (albumId: string, mbid: string): Promise<OkResponse> =>
    fetchApi(`/library/identify/${albumId}`, { method: 'POST', body: JSON.stringify({ mbid }) }),
  dismissAlbumCandidates: (albumId: string): Promise<OkResponse> =>
    fetchApi(`/library/identify/${albumId}`, { method: 'DELETE' }),

  // ─── Cover art fetch ────────────────────────────────────────
  fetchCovers: (): Promise<ApiResponse<FetchStatus>> =>
    fetchApi('/library/covers/fetch', { method: 'POST' }),
  getCoverFetchStatus: (): Promise<ApiResponse<FetchStatus>> =>
    fetchApi('/library/covers/fetch/status'),
  fetchArtistImages: (): Promise<ApiResponse<FetchStatus>> =>
    fetchApi('/library/artists/images/fetch', { method: 'POST' }),
  getArtistImageFetchStatus: (): Promise<ApiResponse<FetchStatus>> =>
    fetchApi('/library/artists/images/fetch/status'),

  // ─── Librespot (alias) ──────────────────────────────────────
  getLibrespotStatus: (): Promise<ApiResponse<LibrespotStatus>> => fetchApi('/librespot/status'),

  // ─── URLs (used by <img>/<audio> tags) ──────────────────────
  // Embed a stream-token (?t=...) when one has been fetched. Call `ensureStreamToken()`
  // once at app startup (e.g. in App.tsx) to prime the cache.
  getStreamUrl: (trackId: string): string =>
    withToken(`${API_BASE}/library/tracks/${trackId}/stream`),
  getAlbumCoverUrl: (albumId: string): string =>
    withToken(`${API_BASE}/library/albums/${albumId}/cover`),
  getArtistImageUrl: (artistId: string): string =>
    withToken(`${API_BASE}/library/artists/${artistId}/image`),
  getTrackCoverUrl: (trackId: string): string =>
    withToken(`${API_BASE}/library/tracks/${trackId}/cover`),
};
