import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  api: {
    providerSearch: vi.fn(),
    search: vi.fn(),
    getPlaybackCapabilities: vi.fn(),
    getTrackCoverUrl: vi.fn((id: string) => `/covers/track/${id}`),
    getAlbumCoverUrl: vi.fn((id: string) => `/covers/${id}`),
  },
  playTrack: vi.fn(),
  toast: vi.fn(),
  deviceId: 'browser',
}));

vi.mock('../../api/client.js', () => ({ api: mocks.api }));
vi.mock('../../context/AudioContext.js', () => ({
  useAudioContext: () => ({ playTrack: mocks.playTrack, selectedDeviceId: mocks.deviceId }),
}));
vi.mock('../../components/Toast.js', () => ({ useToast: () => ({ toast: mocks.toast }) }));

const { default: SearchPage } = await import('../SearchPage.js');

const localBlue = {
  id: 't1',
  title: 'Blue',
  artistName: 'Band',
  albumTitle: 'Album',
  albumId: 'al1',
  duration: 200,
  format: 'mp3',
  sampleRate: 44_100,
  bitDepth: 16,
  replayGainTrack: -7,
  source: 'local',
  availableOn: ['local', 'qobuz', 'tidal', 'spotify'],
  alternatives: [
    { source: 'local', id: 't1', albumId: 'al1', duration: 200 },
    {
      source: 'qobuz',
      id: 'qobuz:99',
      albumId: 'qobuz:al',
      duration: 202,
      sampleRate: 96_000,
      bitDepth: 24,
      playability: { playable: true, browser: true, server: true, external: false },
    },
    {
      source: 'tidal',
      id: 'tidal:7',
      duration: 201,
      playability: {
        playable: false,
        browser: false,
        server: false,
        external: false,
        reason: 'Tidal is catalog/preview only',
      },
    },
    {
      source: 'spotify',
      id: 'spotify:5',
      duration: 201,
      playability: { playable: true, browser: true, server: false, external: true },
    },
  ],
  playability: { playable: true, browser: true, server: true, external: false },
};

const liveMissing = {
  id: 't4',
  title: 'Blue (Live)',
  version: 'Live',
  artistName: 'Band',
  albumTitle: 'Album',
  albumId: 'al1',
  source: 'local',
  availability: 'missing',
  availableOn: ['local'],
  alternatives: [{ source: 'local', id: 't4' }],
  playability: {
    playable: false,
    browser: false,
    server: false,
    external: false,
    reason: 'missing-file',
  },
};

/** V07.2 / V07.4 in the UI: source choice with the other source's id, playability, source status. */
const caps = (qobuz: boolean) => ({
  data: [
    { source: 'local', serverDispatch: true, browser: true, externalPlayer: null },
    {
      source: 'qobuz',
      serverDispatch: qobuz,
      browser: qobuz,
      externalPlayer: null,
      ...(qobuz ? {} : { reason: 'qobuz_not_authenticated' }),
    },
    {
      source: 'spotify',
      serverDispatch: false,
      browser: true,
      externalPlayer: 'spotify-connect',
      reason: 'Spotify plays through Spotify Connect',
    },
  ],
});

describe('SearchPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.deviceId = 'browser';
    mocks.api.getPlaybackCapabilities.mockResolvedValue(caps(true));
    mocks.api.search.mockResolvedValue({ data: { artists: [], albums: [], tracks: [localBlue] } });
    mocks.api.providerSearch.mockResolvedValue({
      data: {
        artists: [],
        albums: [],
        playlists: [],
        tracks: [localBlue, liveMissing],
        sources: [
          {
            source: 'local',
            status: 'ok',
            ms: 3,
            counts: { artists: 0, albums: 0, tracks: 2, playlists: 0 },
          },
          { source: 'qobuz', status: 'timeout', ms: 6000 },
        ],
      },
    });
  });

  it('plays the alternative with that source’s own id and shows versions, missing files and source status', async () => {
    render(
      <MemoryRouter initialEntries={['/search?q=blue']}>
        <SearchPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Live')).toBeInTheDocument());
    expect(screen.getByText('missing')).toBeInTheDocument();
    expect(screen.getByTestId('search-source-status')).toHaveTextContent(
      'qobuz: no answer within 6 s',
    );

    fireEvent.click(screen.getByTitle('Play from qobuz (96.0kHz / 24bit)'));
    await waitFor(() => expect(mocks.playTrack).toHaveBeenCalled());
    // Qobuz's own id and quality; the mp3 format and gain of the file stay behind.
    expect(mocks.playTrack).toHaveBeenCalledWith({
      id: 'qobuz:99',
      source: 'qobuz',
      albumId: 'qobuz:al',
      albumTitle: 'Album',
      artistName: 'Band',
      title: 'Blue',
      duration: 202,
      format: undefined,
      sampleRate: 96_000,
      bitDepth: 24,
    });

    // The missing live file cannot be started.
    const liveButton = screen.getByRole('button', { name: 'Play Blue (Live) (Live)' });
    expect(liveButton).toBeDisabled();
  });

  it('sends the selected sources and quality as filters', async () => {
    render(
      <MemoryRouter initialEntries={['/search?q=blue']}>
        <SearchPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(mocks.api.providerSearch).toHaveBeenCalled());
    expect(mocks.api.providerSearch).toHaveBeenLastCalledWith('blue', {
      quality: undefined,
      sources: undefined,
    });

    fireEvent.click(screen.getByRole('button', { name: 'spotify' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hi-Res' }));
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(mocks.api.providerSearch).toHaveBeenLastCalledWith('blue', {
        quality: 'hires',
        sources: ['local', 'qobuz', 'tidal'],
      }),
    );
  });

  function renderSearch(at = '/search?q=blue') {
    let go!: (to: string) => void;
    function Go() {
      go = useNavigate();
      return null;
    }
    render(
      <MemoryRouter initialEntries={[at]}>
        <Go />
        <SearchPage />
      </MemoryRouter>,
    );
    return { go: (to: string) => act(() => go(to)) };
  }
  const chip = (name: string) => screen.getByRole('button', { name });
  const switchAllOff = () =>
    ['local', 'qobuz', 'tidal', 'spotify'].forEach((s) => fireEvent.click(chip(s)));

  // ─── December plan, 1: no source is no request ───────────────────────

  it('sends nothing with no source chosen: not by button, Enter, mode or link', async () => {
    const { go } = renderSearch('/search');
    switchAllOff();
    expect(screen.getByTestId('no-sources')).toHaveTextContent('Choose at least one source');
    const input = screen.getByPlaceholderText(/Search artists/);
    fireEvent.change(input, { target: { value: 'secret' } });
    expect(chip('Search')).toBeDisabled();
    fireEvent.click(chip('Search'));
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.click(chip('All Sources'));
    go('/search?q=linked');
    expect(mocks.api.providerSearch).not.toHaveBeenCalled();
    expect(mocks.api.search).not.toHaveBeenCalled();

    // Local Only does not look at the source chips.
    fireEvent.click(chip('Local Only'));
    await waitFor(() => expect(mocks.api.search).toHaveBeenCalledTimes(1));
    expect(mocks.api.search.mock.calls[0][0]).toBe('linked');
    expect(screen.queryByTestId('no-sources')).toBeNull();
    fireEvent.click(chip('All Sources'));
    expect(mocks.api.providerSearch).not.toHaveBeenCalled();
  });

  it('keeps a linked search in the mode that is highlighted', async () => {
    const { go } = renderSearch('/search');
    fireEvent.click(chip('Local Only'));
    go('/search?q=linked');
    await waitFor(() => expect(mocks.api.search).toHaveBeenCalledWith('linked', 20, {}));
    expect(mocks.api.providerSearch).not.toHaveBeenCalled();
  });

  // ─── December plan, 5: results belong to a search ────────────────────

  it('marks results from before a filter change and applies the change on request', async () => {
    renderSearch();
    await screen.findByText('Live');
    expect(screen.queryByTestId('filters-changed')).toBeNull();
    fireEvent.click(chip('Lossless'));
    expect(screen.getByTestId('filters-changed')).toBeInTheDocument();
    expect(mocks.api.providerSearch).toHaveBeenCalledTimes(1);
    fireEvent.click(chip('Any quality'));
    expect(screen.queryByTestId('filters-changed')).toBeNull();
    fireEvent.click(chip('Lossless'));
    fireEvent.click(chip('Apply filters'));
    await waitFor(() => expect(screen.queryByTestId('filters-changed')).toBeNull());
    expect(mocks.api.providerSearch).toHaveBeenLastCalledWith('blue', {
      quality: 'lossless',
      sources: undefined,
    });
  });

  it('repeats the same search after a failure', async () => {
    mocks.api.providerSearch.mockRejectedValueOnce(new Error('Service Unavailable'));
    renderSearch();
    expect(await screen.findByRole('alert')).toHaveTextContent('Service Unavailable');
    fireEvent.change(screen.getByPlaceholderText(/Search artists/), { target: { value: 'typo' } });
    fireEvent.click(chip('Try again'));
    expect(await screen.findByText('Live')).toBeInTheDocument();
    expect(mocks.api.providerSearch.mock.calls[1]).toEqual(mocks.api.providerSearch.mock.calls[0]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not repeat a failed search at a source that was switched off since', async () => {
    mocks.api.providerSearch.mockRejectedValueOnce(new Error('Service Unavailable'));
    renderSearch();
    await screen.findByRole('alert');
    fireEvent.click(chip('qobuz'));
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(chip('Apply filters'));
    await waitFor(() =>
      expect(mocks.api.providerSearch).toHaveBeenLastCalledWith('blue', {
        quality: undefined,
        sources: ['local', 'tidal', 'spotify'],
      }),
    );
  });

  it('tells nothing found, a partial outage and a full outage apart', async () => {
    const none = (sources: unknown[]) => ({
      data: { artists: [], albums: [], playlists: [], tracks: [], sources },
    });
    const ok = { source: 'local', status: 'ok', ms: 1 };
    const down = { source: 'qobuz', status: 'error', ms: 1, error: 'service down' };
    mocks.api.providerSearch.mockResolvedValueOnce(none([ok]));
    const { go } = renderSearch();
    expect(await screen.findByText('No results found for "blue"')).toBeInTheDocument();

    mocks.api.providerSearch.mockResolvedValueOnce(none([ok, down]));
    go('/search?q=red');
    expect(
      await screen.findByText('No results found for "red" in the sources that answered'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('search-source-status')).toHaveTextContent('service down');

    mocks.api.providerSearch.mockResolvedValueOnce(none([down]));
    go('/search?q=green');
    expect(await screen.findByRole('alert')).toHaveTextContent('None of the chosen sources');
    expect(chip('Try again')).toBeInTheDocument();
  });

  it('never lets a late answer replace a newer one', async () => {
    let late!: (value: unknown) => void;
    mocks.api.providerSearch.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    const { go } = renderSearch('/search?q=old');
    go('/search?q=blue');
    await screen.findByText('Live');
    await act(async () =>
      late({ data: { artists: [], albums: [], playlists: [], tracks: [], sources: [] } }),
    );
    expect(screen.getByText('Live')).toBeInTheDocument();
  });

  // ─── December plan, 3: a button only where something can play ────────

  it('offers no play button for Tidal and a Connect action for Spotify', async () => {
    renderSearch();
    const choices = await screen.findByTestId('source-choice');
    expect(within(choices).getByText('tidal · view only')).toBeInTheDocument();
    expect(within(choices).queryByRole('button', { name: /tidal/ })).toBeNull();
    fireEvent.click(within(choices).getByRole('button', { name: /spotify connect/ }));
    await waitFor(() =>
      expect(mocks.playTrack).toHaveBeenCalledWith(expect.objectContaining({ id: 'spotify:5' })),
    );
  });

  it.each(['browser', 'dlna-kitchen'])(
    'leaves the queue alone when the source stopped working (%s)',
    async (deviceId) => {
      mocks.deviceId = deviceId;
      mocks.api.getPlaybackCapabilities.mockResolvedValue(caps(false));
      renderSearch();
      fireEvent.click(await screen.findByTitle(/Play from qobuz/));
      await waitFor(() =>
        expect(mocks.toast).toHaveBeenCalledWith(
          expect.stringContaining('Cannot play from qobuz'),
          'error',
        ),
      );
      expect(mocks.playTrack).not.toHaveBeenCalled();
    },
  );

  it('says that a streaming quality is what the source offers', async () => {
    mocks.api.providerSearch.mockResolvedValue({
      data: {
        artists: [],
        albums: [],
        playlists: [],
        tracks: [{ ...localBlue, id: 'qobuz:99', source: 'qobuz', alternatives: [] }],
        sources: [],
      },
    });
    renderSearch();
    await waitFor(() => expect(mocks.api.providerSearch).toHaveBeenCalled());
    expect(screen.queryByTestId('quality-note')).toBeNull();
    fireEvent.click(chip('Lossless'));
    fireEvent.click(chip('Apply filters'));
    expect(await screen.findByTestId('quality-note')).toHaveTextContent('the source offers');
  });
});
