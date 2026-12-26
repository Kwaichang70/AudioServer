import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import express from 'express';
import request from 'supertest';
import type { SearchResults, Track } from '@audioserver/shared';
import { closeDatabase, getRawDb, initDatabase } from '../db/index.js';
import { openApiSpec } from '../openapi.js';
import { providers } from '../providers/registry.js';
import { providersRouter } from '../routes/providers.js';

/**
 * One example answer, checked at both ends: the server produces it here and
 * the OpenAPI schema describes it; client/src/pages/__tests__/
 * search-contract.test.tsx renders the same file.
 */
const example = JSON.parse(
  readFileSync(new URL('../../../shared/fixtures/search-response.json', import.meta.url), 'utf8'),
) as { data: SearchResults };

interface Schema {
  $ref?: string;
  type?: string | readonly string[];
  enum?: readonly string[];
  required?: readonly string[];
  properties?: Readonly<Record<string, Schema>>;
  items?: Schema;
}

/** Every difference between a value and its schema, undocumented fields included. */
function problems(value: unknown, schema: Schema, at = '$'): string[] {
  if (schema.$ref) {
    const name = schema.$ref.split('/').pop()!;
    const target = (openApiSpec.components.schemas as Readonly<Record<string, Schema>>)[name];
    return target ? problems(value, target, at) : [`${at}: unknown schema ${name}`];
  }
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (schema.type && ![schema.type].flat().includes(kind)) {
    return [`${at}: ${kind} instead of ${schema.type}`];
  }
  if (schema.enum && !schema.enum.includes(value as string)) return [`${at}: ${String(value)}`];
  if (kind === 'array' && schema.items) {
    return (value as unknown[]).flatMap((v, i) => problems(v, schema.items!, `${at}[${i}]`));
  }
  if (kind !== 'object' || !schema.properties) return [];
  const object = value as Record<string, unknown>;
  return [
    ...(schema.required ?? []).filter((k) => !(k in object)).map((k) => `${at}.${k}: missing`),
    ...Object.entries(object).flatMap(([k, v]) =>
      schema.properties![k]
        ? problems(v, schema.properties![k], `${at}.${k}`)
        : [`${at}.${k}: not documented`],
    ),
  ];
}

describe('search contract', () => {
  let dir: string;
  const app = express().use('/api/providers', providersRouter);

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'audioserver-contract-'));
    await initDatabase(join(dir, 'contract.db'));
    getRawDb().exec(`
      INSERT INTO artists (id, name, source) VALUES ('ar1', 'Band', 'local');
      INSERT INTO albums (id, title, artist_id, artist_name, source) VALUES ('al1', 'Album', 'ar1', 'Band', 'local');
      INSERT INTO tracks (id, title, album_id, album_title, artist_id, artist_name, artist_names, track_number, disc_number, duration, format, sample_rate, bit_depth, file_path, source, availability)
      VALUES ('t1', 'Blue', 'al1', 'Album', 'ar1', 'Band', 'Band', 1, 1, 200, 'flac', 44100, 16, '/music/blue.flac', 'local', 'available');
    `);
    const status = providers.qobuz.getStatus();
    vi.spyOn(providers.qobuz, 'getStatus').mockReturnValue({ ...status, streamingAvailable: true });
    const blue = (source: 'qobuz' | 'tidal', extra: Partial<Track>): Track => ({
      id: `${source}:1`,
      title: 'Blue',
      albumId: `${source}:al`,
      albumTitle: 'Album',
      artistId: `${source}:ar`,
      artistName: 'Band',
      duration: 201,
      source,
      ...extra,
    });
    const answer = (tracks: Track[]) => ({ artists: [], albums: [], playlists: [], tracks });
    vi.spyOn(providers.qobuz, 'search').mockResolvedValue(
      answer([
        blue('qobuz', { sampleRate: 96_000, bitDepth: 24 }),
        blue('qobuz', { id: 'qobuz:2', duration: 240, version: 'Live' }),
      ]),
    );
    vi.spyOn(providers.tidal, 'search').mockResolvedValue(answer([blue('tidal', {})]));
    vi.spyOn(providers.spotify, 'search').mockRejectedValue(new Error('service down'));
    for (const p of [providers.qobuz, providers.tidal, providers.spotify]) p.isAvailable = true;
  });

  afterAll(() => {
    vi.restoreAllMocks();
    for (const p of [providers.qobuz, providers.tidal, providers.spotify]) p.isAvailable = false;
    closeDatabase();
    rmSync(dir, { recursive: true, force: true });
  });

  it('the server answers with the example', async () => {
    const res = await request(app).get('/api/providers/search?q=blue').expect(200);
    for (const source of res.body.data.sources) source.ms = 1;
    expect(res.body).toEqual(example);
  });

  it('OpenAPI describes the example completely', () => {
    const { schema } =
      openApiSpec.paths['/providers/search'].get.responses[200].content['application/json'];
    expect(problems(example, schema)).toEqual([]);
  });

  it('refuses a list without a searchable source, and asks nobody', async () => {
    vi.mocked(providers.qobuz.search).mockClear();
    for (const query of ['sources=', 'sources=bogus', 'sources[]=bogus', 'sources[x]=local']) {
      const res = await request(app).get(`/api/providers/search?q=blue&${query}`).expect(400);
      expect(res.body.error).toBe('invalid_sources');
    }
    expect(providers.qobuz.search).not.toHaveBeenCalled();
  });
});
