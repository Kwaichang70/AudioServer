import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSocket } from '../useSocket.js';

const mocks = vi.hoisted(() => {
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const socket = {
    connected: true,
    /** The library itself is waiting to try again. */
    active: true,
    disconnect: vi.fn(),
    connect: vi.fn(),
    emit: vi.fn(),
    on: vi.fn((event: string, listener: (...args: unknown[]) => void) => {
      listeners.set(event, listener);
      return socket;
    }),
  };
  return {
    listeners,
    socket,
    io: vi.fn((_opts?: unknown) => socket),
    getMe: vi.fn(),
  };
});

vi.mock('socket.io-client', () => ({ io: mocks.io }));
vi.mock('../../api/client.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client.js')>()),
  api: { getMe: mocks.getMe },
}));

describe('useSocket', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listeners.clear();
    mocks.socket.connected = true;
    mocks.socket.active = true;
    localStorage.clear();
  });

  it('keeps its API stable and re-subscribes after reconnect', () => {
    const { result, rerender } = renderHook(() => useSocket());
    const initialApi = result.current;

    rerender();
    expect(result.current).toBe(initialApi);

    act(() => result.current.subscribeDevice('device-1'));
    expect(mocks.socket.emit).toHaveBeenCalledWith('device:subscribe', 'device-1');

    mocks.socket.emit.mockClear();
    act(() => mocks.listeners.get('connect')?.());

    expect(result.current.connected).toBe(true);
    expect(mocks.socket.emit).toHaveBeenCalledWith('device:subscribe', 'device-1');

    const connectedApi = result.current;
    rerender();
    expect(result.current).toBe(connectedApi);
  });

  // ─── B06: a renewed token is used on reconnect ─────────────────────

  it('sends the token as it is at each (re)connect', () => {
    localStorage.setItem('audioserver_token', 'old');
    renderHook(() => useSocket());
    const auth = (mocks.io.mock.calls[0][0] as { auth: (cb: (v: unknown) => void) => void }).auth;
    const sent: unknown[] = [];
    auth((v) => sent.push(v));
    localStorage.setItem('audioserver_token', 'renewed');
    auth((v) => sent.push(v));
    expect(sent).toEqual([
      expect.objectContaining({ token: 'old' }),
      expect.objectContaining({ token: 'renewed' }),
    ]);
  });

  it('checks the login before signing out on a refused handshake', async () => {
    const lost = vi.fn();
    window.addEventListener('audioserver:session-lost', lost);
    renderHook(() => useSocket());
    // Still valid (the token was only renewed): connect again, stay signed in.
    mocks.getMe.mockResolvedValueOnce({ data: { id: 'u1' } });
    await act(async () => {
      mocks.listeners.get('connect_error')?.(new Error('authentication failed'));
    });
    expect(mocks.socket.connect).toHaveBeenCalled();
    expect(lost).not.toHaveBeenCalled();
    // Really gone: sign out.
    mocks.getMe.mockResolvedValueOnce({ data: null });
    await act(async () => {
      mocks.listeners.get('connect_error')?.(new Error('authentication failed'));
    });
    expect(lost).toHaveBeenCalledTimes(1);
    window.removeEventListener('audioserver:session-lost', lost);
  });

  // ─── December plan, sprint 3: back by itself after a long outage ─────

  const fire = (event: string, ...args: unknown[]) =>
    act(async () => mocks.listeners.get(event)?.(...args));

  it('never stops trying, and is back within 30 seconds of the server', () => {
    renderHook(() => useSocket());
    const opts = mocks.io.mock.calls[0][0] as Record<string, number>;
    expect(opts.reconnectionAttempts).toBe(Infinity);
    // The worst case: one attempt that runs into its timeout plus the longest wait.
    expect(opts.timeout + opts.reconnectionDelayMax).toBeLessThan(30_000);
  });

  it('replays nothing that was chosen while offline: only the current speaker, once', async () => {
    const { result } = renderHook(() => useSocket());
    mocks.socket.connected = false;
    await fire('disconnect', 'transport close');
    act(() => {
      result.current.subscribeDevice('kitchen');
      result.current.setZoneFilter('zone-kitchen');
      result.current.subscribeDevice('living');
      result.current.setZoneFilter('zone-living');
      result.current.requestSync();
    });
    expect(mocks.socket.emit).not.toHaveBeenCalled();
    mocks.socket.connected = true;
    await fire('connect');
    expect(mocks.socket.emit.mock.calls).toEqual([['device:subscribe', 'living']]);
    // A snapshot of the room that was left is not shown.
    await fire('playback:snapshot', { zoneId: 'zone-kitchen', revision: 9 });
    expect(result.current.snapshot).toBeNull();
    await fire('playback:snapshot', { zoneId: 'zone-living', revision: 3 });
    expect(result.current.snapshot).toMatchObject({ zoneId: 'zone-living' });
  });

  it('tries at once when the network is back or the listener asks for it', async () => {
    const { result } = renderHook(() => useSocket());
    act(() => void window.dispatchEvent(new Event('online')));
    // Still connected: ask for the truth, do not drop the connection.
    expect(mocks.socket.emit).toHaveBeenCalledWith('playback:sync');
    expect(mocks.socket.connect).not.toHaveBeenCalled();
    mocks.socket.connected = false;
    act(() => void window.dispatchEvent(new Event('online')));
    expect(mocks.socket.connect).toHaveBeenCalledTimes(1);
    act(() => result.current.reconnect());
    expect(mocks.socket.connect).toHaveBeenCalledTimes(2);
  });

  it('comes back after the server closed the connection, ever slower while it is refused', async () => {
    vi.useFakeTimers();
    try {
      const { unmount } = renderHook(() => useSocket());
      mocks.socket.connected = false;
      mocks.socket.active = false;
      await fire('disconnect', 'io server disconnect');
      expect(mocks.socket.connect).toHaveBeenCalledTimes(1);
      const waits: number[] = [];
      for (let i = 0; i < 6; i++) {
        mocks.socket.connect.mockClear();
        await fire('connect_error', new Error('server is starting'));
        let waited = 0;
        while (mocks.socket.connect.mock.calls.length === 0 && waited < 60_000) {
          vi.advanceTimersByTime(500);
          waited += 500;
        }
        waits.push(waited);
      }
      expect(waits).toEqual([1000, 2000, 4000, 8000, 10_000, 10_000]);
      mocks.socket.connect.mockClear();
      await fire('connect_error', new Error('server is starting'));
      unmount();
      vi.advanceTimersByTime(60_000);
      expect(mocks.socket.connect).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops after the login was revoked', async () => {
    const { result } = renderHook(() => useSocket());
    await fire('session:revoked');
    mocks.socket.connected = false;
    await fire('disconnect', 'io server disconnect');
    act(() => {
      window.dispatchEvent(new Event('online'));
      result.current.reconnect();
    });
    expect(mocks.socket.connect).not.toHaveBeenCalled();
  });
});
