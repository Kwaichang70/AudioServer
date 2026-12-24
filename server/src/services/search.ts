import type { Playability, ProviderType, SearchResults, Track } from '@audioserver/shared';
import { providers } from '../providers/registry.js';
import { getCapabilities, type PlaybackSource } from './playback-resolver.js';

/**
 * Unified search (V07.2): the registry merges and deduplicates, this layer
 * says what the user can do with each result and applies the filters.
 * Playability comes from the same resolver that drives playback, so search
 * never promises what the player cannot deliver.
 */

export interface UnifiedSearchOptions {
  sources?: ProviderType[];
  quality?: 'lossless' | 'hires';
  format?: string;
  limit?: number;
  timeoutMs?: number;
}

const LOSSLESS_FORMATS = new Set(['flac', 'wav', 'aiff', 'aif', 'alac', 'ape']);
/**
 * Streaming sources whose catalogue is lossless. This is what the source
 * offers, not what a speaker ends up playing: the audio path panel shows that.
 */
const LOSSLESS_SOURCES = new Set<ProviderType>(['qobuz', 'tidal']);

/** Sources that can be searched, in the order they are preferred. */
export const SEARCHABLE_SOURCES: readonly ProviderType[] = ['local', 'qobuz', 'tidal', 'spotify'];

/** The caller named sources, but none that can be searched. */
export class SearchSourcesError extends Error {
  readonly code = 'invalid_sources';
  constructor() {
    super(`sources must name at least one of: ${SEARCHABLE_SOURCES.join(', ')}`);
    this.name = 'SearchSourcesError';
  }
}

/**
 * No `sources` at all means every active source. An empty or fully unknown
 * list is refused: falling back to "all" sent a query the user wanted to keep
 * local to outside services.
 */
function parseSources(value: unknown): ProviderType[] | undefined {
  if (value === undefined) return undefined;
  const names = (Array.isArray(value) ? value : [value])
    .filter((v): v is string => typeof v === 'string')
    .flatMap((v) => v.split(','))
    .map((v) => v.trim());
  const wanted = SEARCHABLE_SOURCES.filter((s) => names.includes(s));
  if (wanted.length === 0) throw new SearchSourcesError();
  return wanted;
}

export function parseSearchOptions(query: Record<string, unknown>): UnifiedSearchOptions {
  const options: UnifiedSearchOptions = {};
  const sources = parseSources(query.sources);
  if (sources) options.sources = sources;
  if (query.quality === 'lossless' || query.quality === 'hires') options.quality = query.quality;
  if (typeof query.format === 'string' && /^[a-z0-9]{1,8}$/i.test(query.format)) {
    options.format = query.format.toLowerCase();
  }
  const limit = parseInt(String(query.limit ?? ''), 10);
  if (Number.isFinite(limit) && limit > 0) options.limit = Math.min(limit, 50);
  const timeout = parseInt(String(query.timeoutMs ?? ''), 10);
  if (Number.isFinite(timeout) && timeout >= 500) options.timeoutMs = Math.min(timeout, 30_000);
  return options;
}

function toPlaybackSource(source: ProviderType): PlaybackSource {
  return source as PlaybackSource;
}

/** What can be done with a track from `source` right now. */
export function playabilityFor(track: Pick<Track, 'source' | 'availability'>): Playability {
  if (track.source === 'local' && track.availability === 'missing') {
    return {
      playable: false,
      browser: false,
      server: false,
      external: false,
      reason: 'missing-file',
    };
  }
  if (track.availability === 'unavailable') {
    return {
      playable: false,
      browser: false,
      server: false,
      external: false,
      reason: 'withdrawn',
    };
  }
  const caps = getCapabilities(toPlaybackSource(track.source));
  const external = caps.externalPlayer !== null;
  const playable = caps.browser || caps.serverDispatch || external;
  return {
    playable,
    browser: caps.browser,
    server: caps.serverDispatch,
    external,
    ...(playable ? {} : { reason: caps.reason ?? 'no-full-playback' }),
  };
}

function isLossless(track: Track): boolean {
  if (track.source === 'local') return LOSSLESS_FORMATS.has((track.format ?? '').toLowerCase());
  return LOSSLESS_SOURCES.has(track.source);
}

function isHires(track: Track): boolean {
  if (!isLossless(track)) return false;
  return (track.bitDepth ?? 0) > 16 || (track.sampleRate ?? 0) > 48_000;
}

function passesFilters(track: Track, options: UnifiedSearchOptions): boolean {
  if (options.format) {
    if (track.source !== 'local') return false;
    if ((track.format ?? '').toLowerCase() !== options.format) return false;
  }
  if (options.quality === 'lossless' && !isLossless(track)) return false;
  if (options.quality === 'hires' && !isHires(track)) return false;
  return true;
}

export async function unifiedSearch(
  query: string,
  options: UnifiedSearchOptions = {},
): Promise<SearchResults> {
  const results = await providers.searchAll(query, options.limit ?? 20, {
    sources: options.sources,
    timeoutMs: options.timeoutMs,
    acceptTrack: (track) => passesFilters(track, options),
  });
  const tracks = results.tracks.map((track) => ({
    ...track,
    playability: playabilityFor(track),
    alternatives: track.alternatives?.map((ref) => ({
      ...ref,
      playability: playabilityFor(ref),
    })),
  }));
  return { ...results, tracks };
}
