import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutoLoadMore, useInfiniteLoad } from '../useInfiniteLoad.js';
import { useReloadOnQuery } from '../useFocus.js';

/**
 * December plan, 4: scrolling loads the whole list, not just page one. The
 * page renders its sentinel only once the first page is in, as the album,
 * artist and track pages do.
 */

const TOTAL = 121;
const LIMIT = 50;

type Page = { data: Array<{ id: string }>; meta: Record<string, number> };

function pageOf(page: number, total = TOTAL, prefix = 'item'): Page {
  const start = (page - 1) * LIMIT;
  return {
    data: Array.from({ length: Math.max(0, Math.min(LIMIT, total - start)) }, (_, i) => ({
      id: `${prefix}-${start + i}`,
    })),
    meta: { page, limit: LIMIT, total, totalPages: Math.ceil(total / LIMIT) },
  };
}

function List({ fetch, query = '' }: { fetch: (p: number) => Promise<Page>; query?: string }) {
  const { items, loading, hasMore, loadMore, reload, error, retry } = useInfiniteLoad<{
    id: string;
  }>(fetch as never, LIMIT);
  useReloadOnQuery(query, reload);
  const sentinelRef = useAutoLoadMore(loadMore, {
    enabled: hasMore && !error,
    itemCount: items.length,
  });
  if (loading && items.length === 0) return <p>Loading</p>;
  return (
    <>
      <p data-testid="count">{items.length}</p>
      <p data-testid="unique">{new Set(items.map((i) => i.id)).size}</p>
      <p data-testid="first">{items[0]?.id}</p>
      {error && <button onClick={retry}>Try again</button>}
      {hasMore && (
        <>
          <div ref={sentinelRef} data-testid="sentinel" />
          <button onClick={loadMore}>Load More</button>
        </>
      )}
    </>
  );
}

/** Reports like a browser: once on observe, then only when visibility changes. */
class FakeObserver {
  static live = new Set<FakeObserver>();
  static visible = true;
  private target: Element | null = null;
  constructor(private callback: (entries: Array<{ isIntersecting: boolean }>) => void) {}
  observe(target: Element) {
    this.target = target;
    FakeObserver.live.add(this);
    queueMicrotask(() => this.report());
  }
  report() {
    if (this.target && FakeObserver.live.has(this))
      this.callback([{ isIntersecting: FakeObserver.visible }]);
  }
  disconnect() {
    FakeObserver.live.delete(this);
  }
  static scroll(visible: boolean) {
    if (FakeObserver.visible === visible) return;
    FakeObserver.visible = visible;
    for (const o of [...FakeObserver.live]) o.report();
  }
}

const count = () => Number(screen.getByTestId('count').textContent);

describe('loading more while scrolling', () => {
  beforeEach(() => {
    FakeObserver.live.clear();
    FakeObserver.visible = true;
    vi.stubGlobal('IntersectionObserver', FakeObserver);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('goes 50 → 100 → 121 when the first answer is slow and the end stays in view', async () => {
    const seen: number[] = [];
    let first!: (page: Page) => void;
    const fetch = vi.fn((page: number) =>
      page === 1
        ? new Promise<Page>((resolve) => {
            first = resolve;
          })
        : new Promise<Page>((resolve) => {
            seen.push(count());
            setTimeout(() => resolve(pageOf(page)), 5);
          }),
    );
    const { unmount } = render(<List fetch={fetch} />);
    // Nothing to observe yet: this is where the old hook gave up for good.
    expect(FakeObserver.live.size).toBe(0);
    await act(async () => first(pageOf(1)));
    await waitFor(() => expect(count()).toBe(TOTAL));
    expect(seen).toEqual([50, 100]);
    expect(screen.getByTestId('unique')).toHaveTextContent('121');
    expect(fetch.mock.calls.map((c) => c[0])).toEqual([1, 2, 3]);
    // Complete: nothing is watched any more, and leaving the page is clean.
    expect(FakeObserver.live.size).toBe(0);
    unmount();
    expect(FakeObserver.live.size).toBe(0);
  });

  it('waits until the end of the list comes into view, with one observer at a time', async () => {
    FakeObserver.visible = false;
    const fetch = vi.fn(async (page: number) => pageOf(page));
    const { unmount } = render(<List fetch={fetch} />);
    await waitFor(() => expect(count()).toBe(50));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(FakeObserver.live.size).toBe(1);
    await act(async () => FakeObserver.scroll(true));
    await waitFor(() => expect(count()).toBe(TOTAL));
    unmount();
    expect(FakeObserver.live.size).toBe(0);
  });

  it('starts over after another Focus and ignores the late page of the old one', async () => {
    FakeObserver.visible = false;
    let late!: (page: Page) => void;
    let prefix = 'old';
    const fetch = vi.fn((page: number) =>
      prefix === 'old' && page === 2
        ? new Promise<Page>((resolve) => {
            late = resolve;
          })
        : Promise.resolve(pageOf(page, TOTAL, prefix)),
    );
    const { rerender } = render(<List fetch={fetch} query="" />);
    await waitFor(() => expect(count()).toBe(50));
    await act(async () => FakeObserver.scroll(true));
    prefix = 'new';
    rerender(<List fetch={fetch} query="genre=Jazz" />);
    await waitFor(() => expect(screen.getByTestId('first')).toHaveTextContent('new-0'));
    await act(async () => late(pageOf(2, TOTAL, 'old')));
    await waitFor(() => expect(count()).toBe(TOTAL));
    expect(screen.getByTestId('unique')).toHaveTextContent('121');
    expect(screen.getByTestId('first')).toHaveTextContent('new-0');
  });

  it('does not keep asking a server that fails on page two; trying again finishes the list', async () => {
    let broken = true;
    const fetch = vi.fn(async (page: number) => {
      if (page === 2 && broken) throw new Error('Service Unavailable');
      return pageOf(page);
    });
    render(<List fetch={fetch} />);
    await screen.findByRole('button', { name: 'Try again' });
    // Scrolling away and back is not a reason to try again either.
    await act(async () => FakeObserver.scroll(false));
    await act(async () => FakeObserver.scroll(true));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(count()).toBe(50);
    broken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(count()).toBe(TOTAL));
    expect(screen.getByTestId('unique')).toHaveTextContent('121');
  });

  it('still loads by hand without IntersectionObserver', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    render(<List fetch={async (page) => pageOf(page)} />);
    await waitFor(() => expect(count()).toBe(50));
    for (const expected of [100, TOTAL]) {
      fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
      await waitFor(() => expect(count()).toBe(expected));
    }
    expect(screen.queryByRole('button', { name: 'Load More' })).toBeNull();
  });
});
