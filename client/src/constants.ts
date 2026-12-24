export const API_BASE = '/api';

export const STORAGE_TOKEN = 'audioserver_token';
export const STORAGE_KEYS = {
  authToken: STORAGE_TOKEN,
  selectedDevice: 'audioserver_device',
  crossfade: 'audioserver_crossfade',
  replayGainMode: 'audioserver_replaygain_mode',
  replayGainPreamp: 'audioserver_replaygain_preamp',
  theme: 'audioserver_theme',
  /** Per-tab id (sessionStorage) that identifies this client to the playback session. */
  clientId: 'audioserver_client_id',
  /** Getting-started card on Home hidden by the user (V08.2); returns when the library is empty. */
  onboardingDismissed: 'audioserver_onboarding_dismissed',
} as const;

export const DEFAULT_LIBRARY_PAGE_SIZE = 60;
export const DEFAULT_HISTORY_PAGE_SIZE = 50;

export const DEVICE_POLL_INTERVAL = 2000;
/** How often a browser that plays audio itself confirms it to the server (V05). */
export const PROGRESS_REPORT_INTERVAL = 10_000;
/**
 * How long before the end of a track the browser prepares the next one
 * (R00.1). Far enough ahead that a NAS file is buffered by the boundary, late
 * enough that skipping through an album does not fetch a track per tap.
 */
export const PRELOAD_LEAD_SECONDS = 30;
/** How often the player checks whether it is time to prepare the next track. */
export const PRELOAD_CHECK_INTERVAL = 5000;
export const SOCKET_RECONNECT_DELAY = 1000;
/**
 * The client never stops trying: a tablet on the wall gets no other sign that
 * a NAS is back after a long restart. The longest wait plus one attempt that
 * runs into its timeout stays under the 30 seconds we promise.
 */
export const SOCKET_RECONNECT_DELAY_MAX = 10_000;
export const SOCKET_CONNECT_TIMEOUT = 10_000;
/** A dropped connection that is back within this time is not worth a banner. */
export const CONNECTION_BANNER_DELAY = 3000;

export const SPOTIFY_CONNECT_RECEIVER_NAME = 'AudioServer';

export const SOURCE_COLORS: Record<string, string> = {
  local: 'bg-blue-900/50 text-blue-300',
  spotify: 'bg-green-900/50 text-green-300',
  tidal: 'bg-cyan-900/50 text-cyan-300',
  qobuz: 'bg-purple-900/50 text-purple-300',
};
