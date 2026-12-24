import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { markUpdateReadyForTests, resetServiceWorkerStateForTests } from '../../sw/register.js';

const audio = vi.hoisted(() => ({ connected: true, reconnect: vi.fn() }));
vi.mock('../../context/AudioContext.js', () => ({ useAudioContext: () => ({ ...audio }) }));

const { default: AppStatusBanners } = await import('../AppStatusBanners.js');

describe('AppStatusBanners (V08.1)', () => {
  afterEach(() => {
    vi.useRealTimers();
    audio.connected = true;
    resetServiceWorkerStateForTests();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('shows an honest offline notice and hides it again when the network returns', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    render(<AppStatusBanners />);
    expect(screen.getByTestId('offline-banner')).toHaveTextContent('keeps playing on the NAS');
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByTestId('offline-banner')).toBeNull();
  });

  it('says the server is gone after a moment, offers to reconnect, and clears itself', () => {
    vi.useFakeTimers();
    audio.connected = false;
    const { rerender } = render(<AppStatusBanners />);
    act(() => vi.advanceTimersByTime(2000));
    // A hiccup is not worth a banner.
    expect(screen.queryByTestId('connection-banner')).toBeNull();
    act(() => vi.advanceTimersByTime(1500));
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect now' }));
    expect(audio.reconnect).toHaveBeenCalledTimes(1);
    audio.connected = true;
    rerender(<AppStatusBanners />);
    expect(screen.queryByTestId('connection-banner')).toBeNull();
  });

  it('offers a reload when a new build is waiting, and tells the waiting worker to take over', () => {
    const postMessage = vi.fn();
    render(<AppStatusBanners />);
    expect(screen.queryByTestId('update-banner')).toBeNull();
    act(() => {
      markUpdateReadyForTests({ waiting: { postMessage } } as unknown as ServiceWorkerRegistration);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reload now' }));
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  });
});
