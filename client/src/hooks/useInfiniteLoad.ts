import { useState, useCallback, useRef, useEffect, type RefCallback } from 'react';

interface PaginatedResponse<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

/**
 * Sentinel-based infinite scroll: ref to attach to a <div> at the bottom of
 * the list. When that sentinel scrolls into view (within `rootMargin` of the
 * viewport), `loadMore` fires.
 *
 * Lives here rather than in its own file so the runtime image on the NAS
 * (where `hooks/` was created root-owned by the docker build) doesn't need
 * a brand-new file written.
 *
 * The ref is a callback, so the observer follows the element: the sentinel
 * only appears once the first page is in, long after the hook first ran, and
 * an effect that looked for it at mount never found it.
 *
 * An observer reports changes. A sentinel that is still in view after a page
 * was added (tall screen, short rows) changes nothing, so `itemCount` renews
 * the observer per page: a new one always reports where the element is now.
 *
 * Not observed at all when:
 *   - `enabled` is false: the list is complete, or the last load failed. A
 *     server that keeps failing is asked again by the listener, not by us.
 *   - IntersectionObserver is missing (old WebViews): the manual "Load More"
 *     button is still rendered as a fallback.
 */
export function useAutoLoadMore(
  loadMore: () => void,
  {
    enabled,
    itemCount,
    rootMargin = '400px',
  }: { enabled: boolean; itemCount: number; rootMargin?: string },
): RefCallback<HTMLDivElement> {
  // Mirror loadMore in a ref so a new function doesn't tear down + reattach
  // the observer on every render.
  const loadMoreRef = useRef(loadMore);
  loadMoreRef.current = loadMore;

  return useCallback(
    (sentinel: HTMLDivElement | null) => {
      if (!sentinel || !enabled) return;
      if (typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) loadMoreRef.current();
        },
        { rootMargin },
      );
      observer.observe(sentinel);
      // React runs this when the element goes away or the ref changes.
      return () => observer.disconnect();
    },
    // `itemCount` is not read, it is what renews the observer (see above).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, itemCount, rootMargin],
  );
}

export function useInfiniteLoad<T>(
  fetchFn: (page: number, limit: number) => Promise<PaginatedResponse<T>>,
  limit = 50,
) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  // Why the last load failed, for the page to say so instead of showing an
  // empty library (U03). Cleared by the next load that works.
  const [error, setError] = useState<string | null>(null);

  const fetchRef = useRef(fetchFn);
  fetchRef.current = fetchFn;
  const pageRef = useRef(1);
  const loadingRef = useRef(false);
  // Bumped by reload() to invalidate in-flight requests. Without it, a reload
  // during an in-flight loadMore was silently dropped (the loading guard ate
  // it) and the stale response then appended onto the just-cleared list —
  // leaving a single middle page rendered.
  const epochRef = useRef(0);

  const loadPage = useCallback(
    async (pageNum: number, append: boolean) => {
      if (loadingRef.current) return;
      loadingRef.current = true;
      const epoch = epochRef.current;

      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const res = await fetchRef.current(pageNum, limit);
        if (epoch !== epochRef.current) return; // superseded by reload — it owns the flags now
        setItems((prev) => (append ? [...prev, ...res.data] : res.data));
        setTotal(res.meta.total);
        setHasMore(pageNum < res.meta.totalPages);
        pageRef.current = pageNum;
        setError(null);
      } catch (err) {
        if (epoch !== epochRef.current) return;
        // Keep existing items on error, and say what went wrong.
        setError(err instanceof Error && err.message ? err.message : 'The server did not answer');
      }

      setLoading(false);
      setLoadingMore(false);
      loadingRef.current = false;
    },
    [limit],
  );

  useEffect(() => {
    loadPage(1, false);
  }, [loadPage]);

  const loadMore = useCallback(() => {
    if (loadingRef.current || !hasMore) return;
    loadPage(pageRef.current + 1, true);
  }, [loadPage, hasMore]);

  const reload = useCallback(() => {
    epochRef.current++;
    loadingRef.current = false; // take ownership from any in-flight load
    setItems([]);
    pageRef.current = 1;
    loadPage(1, false);
  }, [loadPage]);

  /** Try the failed load again: the next page, or the first. */
  const retry = useCallback(() => {
    if (pageRef.current >= 1 && items.length > 0) loadPage(pageRef.current + 1, true);
    else loadPage(1, false);
  }, [loadPage, items.length]);

  return { items, loading, loadingMore, total, hasMore, loadMore, reload, error, retry };
}
