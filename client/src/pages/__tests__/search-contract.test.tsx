import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
// The example answer the server is held to in search-contract.test.ts.
import example from '../../../../shared/fixtures/search-response.json';

vi.mock('../../api/client.js', () => ({
  api: {
    providerSearch: vi.fn(() => Promise.resolve(example)),
    getTrackCoverUrl: (id: string) => `/covers/track/${id}`,
    getAlbumCoverUrl: (id: string) => `/covers/${id}`,
  },
}));
vi.mock('../../context/AudioContext.js', () => ({
  useAudioContext: () => ({ playTrack: vi.fn(), selectedDeviceId: 'browser' }),
}));

const { default: SearchPage } = await import('../SearchPage.js');

it('shows the example answer of the server the way it is meant', async () => {
  render(
    <MemoryRouter initialEntries={['/search?q=blue']}>
      <SearchPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText('Tracks (2)')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Play Blue' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Play Blue (Live)' })).toBeEnabled();
  expect(screen.getByText('FLAC / 44.1kHz / 16bit')).toBeInTheDocument();
  const choices = within(screen.getByTestId('source-choice'));
  expect(choices.getByRole('button')).toHaveAttribute('title', 'Play from qobuz (96.0kHz / 24bit)');
  expect(choices.getByText('tidal · view only')).toBeInTheDocument();
  expect(screen.getByTestId('search-source-status')).toHaveTextContent('service down');
});
