import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.js';
import { useToast } from '../components/Toast.js';
import { api } from '../api/client.js';
import LoadError from '../components/LoadError.js';
import { useInfiniteLoad, useAutoLoadMore } from '../hooks/useInfiniteLoad.js';
import { useGridNavigation } from '../hooks/useGridNavigation.js';
import AlbumCover from '../components/AlbumCover.js';
import {
  CardActions,
  openRowMenuFromKey,
  openRowMenuFromPointer,
} from '../components/PlayActions.js';
import { formatQuality } from '../utils/format.js';
import { DEFAULT_LIBRARY_PAGE_SIZE } from '../constants.js';
import { FocusBar } from '../components/FocusPanel.js';
import { useFocus, useReloadOnQuery } from '../hooks/useFocus.js';
import { filterCount, type SortKey } from '../utils/focus.js';

const ALBUM_SORTS: SortKey[] = [
  'title',
  'artist',
  'year',
  'added',
  'lastPlayed',
  'plays',
  'duration',
  'rating',
];

/**
 * "Play all" plays tracks. Album-level sorts that tracks share keep their
 * order; the rest (title, plays, duration) mean something else for a track,
 * so those play album by album.
 */
const albumPlaySort = (sort: string | null) =>
  sort === 'artist' || sort === 'year' || sort === 'added' ? sort : null;

interface Album {
  id: string;
  title: string;
  artistName: string;
  year?: number;
  trackCount?: number;
  format?: string;
  sampleRate?: number;
  bitDepth?: number;
  coverUrl?: string;
  hasCover?: boolean;
}

export default function AlbumsPage() {
  const focus = useFocus();
  const filtered = filterCount(focus.params) > 0;
  const {
    items: albums,
    loading,
    loadingMore,
    total,
    hasMore,
    loadMore,
    reload,
    error,
    retry,
  } = useInfiniteLoad<Album>(
    (page, limit) => api.getAlbums(page, limit, focus.query),
    DEFAULT_LIBRARY_PAGE_SIZE,
  );

  // Infinite-scroll sentinel: fires loadMore when the bottom of the list is
  // within 400px of the viewport. The "Load More" button below stays as a
  // keyboard/no-JS fallback.
  const sentinelRef = useAutoLoadMore(loadMore, {
    enabled: hasMore && !error,
    itemCount: albums.length,
  });
  useReloadOnQuery(focus.query, reload);
  const { containerRef, onKeyDown } = useGridNavigation<HTMLDivElement>(albums.length);

  // U04: a scan is an admin action (the server refuses it otherwise), so only
  // an admin is offered the button; a failed start says so instead of nothing.
  const { isAdmin } = useAuth();
  const { toast } = useToast();
  const startScan = async () => {
    try {
      await api.scanLibrary();
      toast('Library scan started', 'info');
    } catch (err) {
      toast(`Scan failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
    reload();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">
          Albums <span className="text-sm font-normal text-gray-500">({total})</span>
        </h2>
        {isAdmin && (
          <button
            onClick={startScan}
            className="px-3 py-1 text-sm bg-surface-light border border-white/10 rounded hover:border-accent transition"
          >
            Scan Library
          </button>
        )}
      </div>

      <FocusBar focus={focus} sorts={ALBUM_SORTS} playSort={albumPlaySort} />

      {loading && albums.length === 0 ? (
        <p className="text-gray-400">Loading albums...</p>
      ) : error && albums.length === 0 ? (
        <LoadError what="albums" message={error} onRetry={retry} />
      ) : albums.length === 0 && filtered ? (
        <p className="text-center py-20 text-gray-400">No albums match this Focus.</p>
      ) : albums.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-gray-400 mb-4">No albums found in your library.</p>
          {isAdmin ? (
            <button
              onClick={startScan}
              className="px-4 py-2 bg-accent rounded hover:bg-accent-hover transition"
            >
              Scan Library
            </button>
          ) : (
            <p className="text-sm text-gray-500">Ask an administrator to scan the library.</p>
          )}
        </div>
      ) : (
        <>
          {/* Roving-tabindex keyboard nav over the album-card links. The group
              owns the delegated arrow-key handler; the links own focus. */}
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- delegates arrow keys to focusable card links */}
          <div
            ref={containerRef}
            onKeyDown={onKeyDown}
            role="group"
            aria-label="Albums"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4"
          >
            {albums.map((album) => (
              <div key={album.id} data-play-actions-row className="group relative">
                <Link
                  to={`/albums/${album.id}`}
                  data-grid-item
                  onKeyDown={openRowMenuFromKey}
                  onContextMenu={openRowMenuFromPointer}
                  className="group block bg-surface-light rounded-lg p-3 hover:bg-surface transition focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <div className="mb-2">
                    <AlbumCover
                      albumId={album.id}
                      title={album.title}
                      artistName={album.artistName}
                      coverUrl={album.coverUrl}
                      hasCover={album.hasCover}
                    />
                  </div>
                  <p className="text-sm font-medium truncate group-hover:text-accent transition">
                    {album.title}
                  </p>
                  <p className="text-xs text-gray-400 truncate">{album.artistName}</p>
                  <div className="flex items-center gap-1.5">
                    {album.year && <span className="text-xs text-gray-500">{album.year}</span>}
                    {formatQuality(album) && (
                      <span className="text-[10px] px-1 py-0.5 rounded bg-white/5 text-gray-500 truncate">
                        {formatQuality(album)}
                      </span>
                    )}
                  </div>
                </Link>
                <CardActions target={{ kind: 'album', albumId: album.id, title: album.title }} />
              </div>
            ))}
          </div>

          {error && albums.length > 0 && (
            <LoadError compact what="more albums" message={error} onRetry={retry} />
          )}
          {hasMore && (
            <>
              <div ref={sentinelRef} className="h-10" aria-hidden="true" />
              <div className="flex justify-center mt-2">
                <button
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="px-6 py-2 bg-surface-light border border-white/10 rounded hover:border-accent transition disabled:opacity-50"
                >
                  {loadingMore ? 'Loading...' : `Load More (${albums.length} of ${total})`}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
