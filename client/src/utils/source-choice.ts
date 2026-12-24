import type { Playability, ProviderType, SourceRef } from '@audioserver/shared';
import type { SourceCapabilities } from '../api/types.js';
import type { TrackInfo } from '../types/playback.js';

/**
 * Choosing between versions of one recording: what each source can do, and
 * the track as that source knows it.
 */

const PLAYABLE_TRACK_SOURCES = new Set<ProviderType>(['local', 'qobuz', 'spotify', 'radio']);

/** `playability` comes from the server; an older server leaves it out. */
export function isPlayableSource(source: ProviderType, playability?: Playability): boolean {
  return playability ? playability.playable : PLAYABLE_TRACK_SOURCES.has(source);
}

/** Two words for a version that cannot be started. */
export function notPlayableLabel(source: ProviderType, playability?: Playability): string {
  if (playability?.reason === 'missing-file') return 'file missing';
  if (playability?.reason === 'withdrawn') return 'withdrawn';
  if (source === 'tidal') return 'view only';
  return 'unavailable';
}

/**
 * The same recording at another source, with that source's own id, quality
 * and availability. What the source did not say stays empty: the format or
 * ReplayGain of the first version says nothing about this one.
 */
export function alternativeTrack(
  track: Pick<TrackInfo, 'title' | 'artistName' | 'albumTitle'>,
  alt: SourceRef,
): TrackInfo {
  return {
    id: alt.id,
    title: track.title,
    artistName: track.artistName,
    albumTitle: track.albumTitle,
    albumId: alt.albumId || undefined,
    duration: alt.duration,
    format: alt.format,
    sampleRate: alt.sampleRate,
    bitDepth: alt.bitDepth,
    source: alt.source,
  };
}

/**
 * Why the chosen output cannot play this source right now, or null when it
 * can. Search results can be minutes old, so this is asked again at the tap.
 */
export function whyOutputCannotPlay(
  source: ProviderType,
  deviceId: string,
  capabilities: SourceCapabilities[],
): string | null {
  const caps = capabilities.find((c) => c.source === source);
  if (!caps) return `${source} is not available`;
  // Spotify has no stream URL: a browser, a speaker and a Connect device all
  // need the connected account (`browser`), never the NAS itself.
  // A Connect device only takes Spotify; other sources then play in the browser.
  const onSpeaker = deviceId !== 'browser' && !deviceId.startsWith('spotify-connect:');
  const ok = source !== 'spotify' && onSpeaker ? caps.serverDispatch : caps.browser;
  return ok ? null : (caps.reason ?? `${source} cannot be played here`);
}
