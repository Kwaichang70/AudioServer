import { useState, useEffect, useRef } from 'react';
import { isUnplayable, unplayableLabel } from '../utils/availability.js';
import FavoriteButton from '../components/FavoriteButton.js';
import { Link, useSearchParams } from 'react-router-dom';
import type {
  Playability,
  ProviderType,
  SearchResults,
  SearchSourceStatus,
  SourceRef,
  Track,
} from '@audioserver/shared';
import { api, type SearchFilters } from '../api/client.js';
import PlayActions, { toTrackInfo } from '../components/PlayActions.js';
import LoadError from '../components/LoadError.js';
import { useToast } from '../components/Toast.js';
import Chip from '../components/ui/Chip.js';
import { useAudioContext, type TrackInfo } from '../context/AudioContext.js';
import { SOURCE_COLORS } from '../constants.js';
import { formatQuality } from '../utils/format.js';
import {
  alternativeTrack,
  isPlayableSource,
  notPlayableLabel,
  whyOutputCannotPlay,
} from '../utils/source-choice.js';

const ALL_SOURCES: ProviderType[] = ['local', 'qobuz', 'tidal', 'spotify'];

const PLAYABILITY_REASONS: Record<string, string> = {
  'missing-file': 'File not found on disk (see Settings → Local Library)',
  withdrawn: 'No longer offered by this source',
  'no-full-playback': 'This source cannot be played in full',
};

function explainPlayability(p: Playability | undefined): string | undefined {
  if (!p || p.playable) return undefined;
  return (p.reason && PLAYABILITY_REASONS[p.reason]) || p.reason || 'Not playable';
}

function describeSource(status: SearchSourceStatus): string {
  switch (status.status) {
    case 'ok':
      return `${status.source}: ${status.counts?.tracks ?? 0} tracks (${status.ms} ms)`;
    case 'timeout':
      return `${status.source}: no answer within ${Math.round(status.ms / 1000)} s`;
    case 'error':
      return `${status.source}: unreachable (${status.error ?? 'error'})`;
    default:
      return `${status.source}: not connected`;
  }
}

function SourceBadge({ source }: { source?: ProviderType }) {
  if (!source || source === 'local') return null;
  return (
    <span
      className={`text-[10px] px-1.5 py-0.5 rounded ${SOURCE_COLORS[source] || 'bg-gray-700 text-gray-300'}`}
    >
      {source}
    </span>
  );
}

function SourceBadges({
  source,
  availableOn,
}: {
  source?: ProviderType;
  availableOn?: ProviderType[];
}) {
  const sources = availableOn?.length ? availableOn : source ? [source] : [];
  const visibleSources = sources.filter((s) => s !== 'local');
  if (visibleSources.length === 0) return null;
  return (
    <>
      {visibleSources.map((s) => (
        <SourceBadge key={s} source={s} />
      ))}
    </>
  );
}

function isPlayableTrack(track: Track): boolean {
  return isPlayableSource(track.source ?? 'local', track.playability);
}

type SearchMode = 'all' | 'local';

/** One search as it was sent, so it can be repeated and compared. */
interface ExecutedSearch {
  q: string;
  mode: SearchMode;
  sources: ProviderType[];
  quality: SearchFilters['quality'];
}

/** Would these two ask the same sources for the same quality? */
function sameFilters(a: Omit<ExecutedSearch, 'q'>, b: Omit<ExecutedSearch, 'q'>): boolean {
  if (a.mode !== b.mode || a.quality !== b.quality) return false;
  // The source chips say nothing about a local search.
  if (a.mode === 'local') return true;
  return a.sources.length === b.sources.length && a.sources.every((s) => b.sources.includes(s));
}

/** Every source that was asked failed: that is an outage, not "nothing found". */
function allSourcesFailed(results: SearchResults): boolean {
  const asked = (results.sources ?? []).filter((s) => s.status !== 'unavailable');
  return asked.length > 0 && asked.every((s) => s.status !== 'ok');
}

/** The same recording at another source: play it there, or say why not (V07.2). */
function SourceChoice({
  track,
  alt,
  onPlay,
}: {
  track: Track;
  alt: SourceRef;
  onPlay: (track: TrackInfo, source: ProviderType) => void;
}) {
  const look = `text-[10px] px-1.5 py-0.5 rounded border border-white/10 ${SOURCE_COLORS[alt.source] || 'text-gray-300'}`;
  if (!isPlayableSource(alt.source, alt.playability)) {
    return (
      <span className={`${look} opacity-70`} title={explainPlayability(alt.playability)}>
        {alt.source} · {notPlayableLabel(alt.source, alt.playability)}
      </span>
    );
  }
  const viaConnect = alt.playability?.external === true;
  const quality = formatQuality(alt);
  return (
    <button
      type="button"
      onClick={() => onPlay(alternativeTrack(track, alt), alt.source)}
      className={`${look} hover:border-accent`}
      title={
        (viaConnect ? `Play with ${alt.source} connect` : `Play from ${alt.source}`) +
        (quality ? ` (${quality})` : '')
      }
    >
      ▶ {alt.source}
      {viaConnect ? ' connect' : ''}
    </button>
  );
}

export default function SearchPage() {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  /** The results on screen, with the search they belong to. */
  const [shown, setShown] = useState<{ search: ExecutedSearch; results: SearchResults } | null>(
    null,
  );
  /** The last search when it got no answer, so it can be repeated. */
  const [failed, setFailed] = useState<{ search: ExecutedSearch; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [searchMode, setSearchMode] = useState<SearchMode>('all');
  const [sources, setSources] = useState<ProviderType[]>(ALL_SOURCES);
  const [quality, setQuality] = useState<SearchFilters['quality']>(undefined);
  const { playTrack, selectedDeviceId } = useAudioContext();
  const { toast } = useToast();
  // Monotonic sequence guards against out-of-order responses: a slow 'all
  // sources' search must not overwrite the results of a newer query.
  const searchSeqRef = useRef(0);
  const doSearch = async (mode: SearchMode, q: string = query) => {
    if (!q.trim()) return;
    // No source chosen means no request. An empty list must never turn into
    // "every source": the listener may have switched them off on purpose.
    if (mode === 'all' && sources.length === 0) return;
    const seq = ++searchSeqRef.current;
    const search: ExecutedSearch = { q, mode, sources, quality };
    setLoading(true);
    try {
      let results: SearchResults;
      if (mode === 'all') {
        // Unified search already includes local + active providers and performs
        // edition-aware deduplication on the server (V07).
        const res = await api.providerSearch(q, {
          quality,
          sources: sources.length === ALL_SOURCES.length ? undefined : sources,
        });
        results = res.data;
      } else {
        const res = await api.search(q, 20, { quality });
        results = { playlists: [], ...res.data };
      }
      if (seq !== searchSeqRef.current) return;
      setShown({ search, results });
      setFailed(null);
    } catch (err) {
      if (seq !== searchSeqRef.current) return;
      setShown(null);
      setFailed({
        search,
        message: err instanceof Error && err.message ? err.message : 'The server did not answer',
      });
    }
    setLoading(false);
  };

  const results = shown?.results ?? null;
  const noSources = searchMode === 'all' && sources.length === 0;
  const lastSearch = failed?.search ?? shown?.search;
  const filtersChanged =
    !!lastSearch && !sameFilters(lastSearch, { mode: searchMode, sources, quality });
  /** Search again for what is on screen, with the filters as they are now. */
  const searchAgain = () => doSearch(searchMode, lastSearch?.q ?? query);

  // Another source for the same recording. The results may be old, so ask
  // what the chosen output can play before the queue is touched.
  const playSeqRef = useRef(0);
  const playNow = (track: TrackInfo) => {
    playSeqRef.current++;
    playTrack(track);
  };
  const playAlternative = async (track: TrackInfo, source: ProviderType) => {
    const seq = ++playSeqRef.current;
    let problem: string | null;
    try {
      const { data } = await api.getPlaybackCapabilities();
      problem = whyOutputCannotPlay(source, selectedDeviceId ?? 'browser', data);
    } catch {
      problem = 'the server did not answer';
    }
    if (seq !== playSeqRef.current) return;
    if (problem) toast(`Cannot play from ${source}: ${problem}`, 'error');
    else playTrack(track);
  };

  // Deep-linked search (e.g. from a ListenBrainz recommendation): pick up ?q=
  // and run it, in the mode that is highlighted: a listener who chose Local
  // Only stays local. Re-runs if the param changes while staying on the page.
  useEffect(() => {
    const q = searchParams.get('q') ?? '';
    if (q.trim()) {
      setQuery(q);
      doSearch(searchMode, q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  return (
    <div>
      <h2 className="text-2xl font-bold mb-6">Search</h2>
      <div className="flex gap-2 mb-4">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && doSearch(searchMode)}
          placeholder="Search artists, albums, tracks..."
          className="flex-1 px-4 py-2 bg-surface-light border border-white/10 rounded text-white placeholder-gray-500 focus:outline-none focus:border-accent"
        />
        <button
          onClick={() => doSearch(searchMode)}
          disabled={loading || noSources}
          className="px-6 py-2 bg-accent rounded hover:bg-accent-hover transition disabled:opacity-50"
        >
          {loading ? '...' : 'Search'}
        </button>
      </div>

      {/* Source toggle */}
      <div className="flex gap-2 mb-6">
        <button
          onClick={() => {
            setSearchMode('all');
            doSearch('all');
          }}
          className={`px-3 py-1 text-xs rounded transition ${
            searchMode === 'all'
              ? 'bg-accent text-on-accent'
              : 'bg-surface-light text-gray-400 hover:text-white'
          }`}
        >
          All Sources
        </button>
        <button
          onClick={() => {
            setSearchMode('local');
            doSearch('local');
          }}
          className={`px-3 py-1 text-xs rounded transition ${
            searchMode === 'local'
              ? 'bg-accent text-on-accent'
              : 'bg-surface-light text-gray-400 hover:text-white'
          }`}
        >
          Local Only
        </button>
      </div>

      {/* Filters (V07.2): which sources to ask, which quality to show */}
      <div className="flex flex-wrap items-center gap-2 mb-6 text-xs" data-testid="search-filters">
        {searchMode === 'all' &&
          ALL_SOURCES.map((s) => {
            const on = sources.includes(s);
            return (
              <Chip
                key={s}
                pressed={on}
                onClick={() =>
                  setSources((prev) =>
                    prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s],
                  )
                }
              >
                {s}
              </Chip>
            );
          })}
        <span className="text-gray-600 mx-1">|</span>
        {(
          [
            [undefined, 'Any quality'],
            ['lossless', 'Lossless'],
            ['hires', 'Hi-Res'],
          ] as Array<[SearchFilters['quality'], string]>
        ).map(([value, label]) => (
          <Chip key={label} pressed={quality === value} onClick={() => setQuality(value)}>
            {label}
          </Chip>
        ))}
      </div>

      {noSources && (
        <p role="status" className="text-sm text-amber-300 mb-4" data-testid="no-sources">
          Choose at least one source to search.
        </p>
      )}

      {filtersChanged && !noSources && !loading && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 text-sm text-gray-300 mb-4"
          data-testid="filters-changed"
        >
          <span>
            {failed
              ? 'The filters changed since this search.'
              : 'These results are from before you changed the filters.'}
          </span>
          <button
            type="button"
            onClick={searchAgain}
            className="px-3 py-1 text-xs rounded bg-accent text-on-accent hover:bg-accent-hover transition"
          >
            Apply filters
          </button>
        </div>
      )}

      {failed && !loading && !filtersChanged && !noSources && (
        <LoadError what="search results" message={failed.message} onRetry={searchAgain} />
      )}

      {shown?.search.quality &&
        results?.tracks?.some((t) => t.source === 'qobuz' || t.source === 'tidal') && (
          <p className="text-xs text-gray-500 mb-4" data-testid="quality-note">
            For Qobuz and Tidal this is the quality the source offers. What your speaker receives is
            under Settings → Playback → Audio path.
          </p>
        )}

      {results?.sources && results.sources.some((s) => s.status !== 'ok') && (
        <p className="text-xs text-amber-300 mb-4" data-testid="search-source-status">
          {results.sources
            .filter((s) => s.status !== 'ok')
            .map(describeSource)
            .join(' · ')}
        </p>
      )}

      {results && (
        <div className="space-y-8" aria-busy={loading}>
          {results.artists?.length > 0 && (
            <section>
              <h3 className="text-lg font-semibold mb-3 text-gray-300">
                Artists ({results.artists.length})
              </h3>
              <div className="flex gap-3 flex-wrap">
                {results.artists.map((a, i) => (
                  <span key={`${a.source}-${a.id}-${i}`} className="inline-flex items-center gap-1">
                    <Link
                      to={
                        a.source === 'local'
                          ? `/artists/${a.id}`
                          : `/search?q=${encodeURIComponent(a.name)}`
                      }
                      className="flex items-center gap-2 px-4 py-2 bg-surface-light rounded-full text-sm hover:bg-surface hover:text-accent transition"
                    >
                      {a.imageUrl && (
                        <img
                          src={a.imageUrl}
                          alt=""
                          className="w-6 h-6 rounded-full object-cover"
                        />
                      )}
                      {a.name}
                      <SourceBadges source={a.source} availableOn={a.availableOn} />
                    </Link>
                    {a.source === 'local' && (
                      <PlayActions target={{ kind: 'artist', artistId: a.id, name: a.name }} />
                    )}
                  </span>
                ))}
              </div>
            </section>
          )}

          {results.albums?.length > 0 && (
            <section>
              <h3 className="text-lg font-semibold mb-3 text-gray-300">
                Albums ({results.albums.length})
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                {results.albums.map((a, i) => (
                  <div key={`${a.source}-${a.id}-${i}`} className="relative">
                    <Link
                      to={`/albums/${a.id}`}
                      className="block bg-surface-light rounded-lg p-3 hover:bg-surface transition group"
                    >
                      <div className="aspect-square bg-surface-dark rounded mb-2 overflow-hidden">
                        {a.coverUrl ? (
                          <img
                            src={a.coverUrl}
                            alt={a.title}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            decoding="async"
                          />
                        ) : a.source === 'local' ? (
                          <img
                            src={api.getAlbumCoverUrl(a.id)}
                            alt={a.title}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1 mb-0.5">
                        <p className="text-sm font-medium truncate group-hover:text-accent transition flex-1">
                          {a.title}
                        </p>
                        <SourceBadges source={a.source} availableOn={a.availableOn} />
                      </div>
                      <p className="text-xs text-gray-400 truncate">{a.artistName}</p>
                    </Link>
                    {/* A button may not sit inside a link, so it overlays the card. Only
                      library albums: the actions fetch the album's tracks from the library. */}
                    {a.source === 'local' && (
                      <div className="absolute top-4 right-4">
                        <PlayActions
                          target={{ kind: 'album', albumId: a.id, title: a.title }}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white transition hover:bg-black/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {results.tracks?.length > 0 && (
            <section>
              <h3 className="text-lg font-semibold mb-3 text-gray-300">
                Tracks ({results.tracks.length})
              </h3>
              <div className="space-y-0.5">
                {results.tracks.map((t, i) => (
                  // Use index to ensure unique keys across local + spotify results
                  <div
                    key={`${t.id}-${i}`}
                    className={`w-full flex flex-wrap sm:flex-nowrap items-center gap-2 px-3 py-2 rounded hover:bg-surface-light transition ${
                      isPlayableTrack(t) ? '' : 'opacity-70'
                    }`}
                    title={explainPlayability(t.playability)}
                  >
                    <button
                      type="button"
                      onClick={() => playNow(t)}
                      disabled={!isPlayableTrack(t)}
                      className="flex-1 min-w-0 text-left flex items-center gap-4 disabled:cursor-not-allowed"
                      aria-label={`Play ${t.title}${t.version ? ` (${t.version})` : ''}`}
                    >
                      <div className="w-8 h-8 rounded bg-surface-dark overflow-hidden shrink-0">
                        {t.source === 'local' && (
                          <img
                            src={api.getTrackCoverUrl(t.id)}
                            alt=""
                            className="w-full h-full object-cover"
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        )}
                      </div>
                      {/* On a phone the artist goes under the title; side by side the
                          title was left with one letter. */}
                      <span className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:gap-4">
                        <span className="text-sm font-medium sm:flex-1 min-w-0 truncate">
                          {t.title}
                          {t.version && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-gray-300">
                              {t.version}
                            </span>
                          )}
                          {isUnplayable(t) && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 uppercase">
                              {unplayableLabel(t)}
                            </span>
                          )}
                        </span>
                        <span className="text-xs text-gray-500 truncate sm:max-w-[200px]">
                          {t.artistName} &mdash; {t.albumTitle}
                        </span>
                      </span>
                      {formatQuality(t) && (
                        <span className="hidden lg:inline text-xs text-gray-500 shrink-0">
                          {formatQuality(t)}
                        </span>
                      )}
                      <SourceBadges source={t.source} availableOn={t.availableOn} />
                      {!isPlayableTrack(t) && !isUnplayable(t) && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-gray-300 shrink-0">
                          {notPlayableLabel(t.source ?? 'local', t.playability)}
                        </span>
                      )}
                    </button>
                    {/* Source choice (V07.2): the same recording elsewhere, played with that source's id */}
                    {t.alternatives && t.alternatives.length > 1 && (
                      <span
                        className="order-last sm:order-none w-full sm:w-auto pl-12 sm:pl-0 flex flex-wrap gap-1 sm:shrink-0"
                        data-testid="source-choice"
                      >
                        {t.alternatives
                          .filter((alt) => alt.source !== t.source)
                          .map((alt) => (
                            <SourceChoice
                              key={alt.source}
                              track={t}
                              alt={alt}
                              onPlay={playAlternative}
                            />
                          ))}
                      </span>
                    )}
                    {/* R01.2: play next / add to queue without losing the queue */}
                    <FavoriteButton kind="track" id={t.id} title={t.title} />
                    {isPlayableTrack(t) && (
                      <PlayActions target={{ kind: 'track', track: toTrackInfo(t) }} />
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {results.playlists?.length > 0 && (
            <section>
              <h3 className="text-lg font-semibold mb-3 text-gray-300">
                Playlists ({results.playlists.length})
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {results.playlists.map((p) => (
                  <div key={p.id} className="bg-surface-light rounded-lg p-3">
                    <div className="flex items-center gap-1 mb-0.5">
                      <p className="text-sm font-medium truncate flex-1">{p.name}</p>
                      <SourceBadges source={p.source} availableOn={p.availableOn} />
                    </div>
                    <p className="text-xs text-gray-500">{p.trackCount || 0} tracks</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {!results.artists?.length &&
            !results.albums?.length &&
            !results.tracks?.length &&
            !results.playlists?.length &&
            (allSourcesFailed(results) ? (
              !filtersChanged &&
              !noSources && (
                <LoadError
                  what="search results"
                  message="None of the chosen sources answered."
                  onRetry={searchAgain}
                />
              )
            ) : (
              <p className="text-gray-500 text-center py-8">
                No results found for "{shown?.search.q}"
                {results.sources?.some((s) => s.status === 'timeout' || s.status === 'error') &&
                  ' in the sources that answered'}
              </p>
            ))}
        </div>
      )}
    </div>
  );
}
