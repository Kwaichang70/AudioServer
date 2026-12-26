// Curated OpenAPI 3.1 description of the core AudioServer HTTP API. Served as
// machine-readable JSON at GET /api/openapi.json (public — it's documentation,
// no secrets). Paste the URL into editor.swagger.io / Postman / an IDE to
// browse it. It covers the stable public surface, not every internal endpoint;
// request bodies mirror the zod schemas the routes validate against.

const ok = (description: string) => ({ description });

const pageParams = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200 } },
];

/**
 * Focus (R05.1): one filter language for albums, artists and tracks. Lists
 * take repeated keys or comma lists; OR within a filter, AND across filters.
 * Unknown values are ignored, so an old bookmark never breaks a page.
 */
const list = { type: 'array', items: { type: 'string' } };
const focusParams = [
  {
    name: 'sort',
    in: 'query',
    schema: {
      type: 'string',
      enum: ['title', 'artist', 'year', 'added', 'lastPlayed', 'plays', 'duration', 'rating'],
    },
  },
  { name: 'order', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'] } },
  { name: 'genre', in: 'query', schema: list, style: 'form', explode: true },
  { name: 'yearFrom', in: 'query', schema: { type: 'integer' } },
  { name: 'yearTo', in: 'query', schema: { type: 'integer' } },
  { name: 'format', in: 'query', schema: list, style: 'form', explode: true },
  { name: 'quality', in: 'query', schema: { type: 'string', enum: ['lossless', 'hires'] } },
  { name: 'source', in: 'query', schema: list, style: 'form', explode: true },
  { name: 'label', in: 'query', schema: list, style: 'form', explode: true },
  {
    name: 'composer',
    in: 'query',
    description: 'Composer artist ids',
    schema: list,
    style: 'form',
    explode: true,
  },
  {
    name: 'tag',
    in: 'query',
    description: 'Tag ids you can see (an album counts through its artist and tracks too)',
    schema: list,
    style: 'form',
    explode: true,
  },
  { name: 'favorite', in: 'query', description: 'My favourites', schema: { type: 'boolean' } },
  {
    name: 'playedWithin',
    in: 'query',
    description: 'Played by me in the last N days',
    schema: { type: 'integer', minimum: 1 },
  },
  {
    name: 'addedWithin',
    in: 'query',
    description: 'Added in the last N days',
    schema: { type: 'integer', minimum: 1 },
  },
  { name: 'unplayed', in: 'query', description: 'Never played by me', schema: { type: 'boolean' } },
  {
    name: 'ratingMin',
    in: 'query',
    description: 'At least this many of my stars',
    schema: { type: 'integer', minimum: 1, maximum: 5 },
  },
  {
    name: 'rule',
    in: 'query',
    description:
      'Field condition as JSON ({ field, operator, value, value2? }), as smart playlists had them; repeatable, ANDed',
    schema: list,
    style: 'form',
    explode: true,
  },
  {
    name: 'dedupeEditions',
    in: 'query',
    description: 'One edition per album, the best quality',
    schema: { type: 'boolean' },
  },
];

const Pagination = {
  type: 'object',
  properties: {
    page: { type: 'integer' },
    pageSize: { type: 'integer' },
    total: { type: 'integer' },
    hasMore: { type: 'boolean' },
  },
} as const;

export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'AudioServer API',
    version: '0.1.0',
    description:
      'Self-hosted music streamer: local library, streaming providers (Spotify/Qobuz/Tidal), and multi-room device output. All `/api/*` routes except the public ones below require a Bearer JWT.',
  },
  servers: [{ url: '/api', description: 'Same-origin API root' }],
  tags: [
    { name: 'Auth' },
    { name: 'Health' },
    { name: 'Library' },
    { name: 'Playlists' },
    { name: 'Providers' },
    { name: 'Devices' },
    { name: 'Playback' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      streamToken: {
        type: 'apiKey',
        in: 'query',
        name: 't',
        description: 'Short-lived HMAC token for <img>/<audio> URLs (GET /api/auth/stream-token).',
      },
    },
    schemas: {
      // The search contract. The same example answer (shared/fixtures/
      // search-response.json) is checked against these schemas, produced by
      // the server's search and rendered by the app's search page.
      Playability: {
        type: 'object',
        description: 'What can play an item right now',
        required: ['playable', 'browser', 'server', 'external'],
        properties: {
          playable: { type: 'boolean' },
          browser: { type: 'boolean', description: 'This browser can play it itself' },
          server: { type: 'boolean', description: 'The server can hand it to a speaker' },
          external: { type: 'boolean', description: 'Needs an external player (Spotify Connect)' },
          reason: { type: 'string', description: 'Why not, when it cannot play' },
        },
      },
      SourceRef: {
        type: 'object',
        description: 'The same item at one source, with its own id and quality',
        required: ['source', 'id'],
        properties: {
          source: { type: 'string', enum: ['local', 'qobuz', 'tidal', 'spotify', 'radio'] },
          id: { type: 'string' },
          albumId: { type: 'string' },
          version: { type: 'string', description: 'Edition label, such as Live' },
          duration: { type: 'number', description: 'Seconds' },
          format: { type: 'string' },
          sampleRate: { type: 'number', description: 'Hz' },
          bitDepth: { type: 'number' },
          availability: { type: 'string', enum: ['available', 'missing', 'unavailable'] },
          playability: { $ref: '#/components/schemas/Playability' },
        },
      },
      SearchTrack: {
        type: 'object',
        required: ['id', 'title', 'albumId', 'albumTitle', 'artistId', 'artistName', 'source'],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          albumId: { type: 'string' },
          albumTitle: { type: 'string' },
          artistId: { type: 'string' },
          artistName: { type: 'string' },
          artistNames: { type: ['string', 'null'] },
          trackNumber: { type: ['number', 'null'] },
          discNumber: { type: ['number', 'null'] },
          duration: { type: ['number', 'null'], description: 'Seconds' },
          format: { type: ['string', 'null'] },
          sampleRate: { type: ['number', 'null'], description: 'Hz' },
          bitDepth: { type: ['number', 'null'] },
          filePath: { type: ['string', 'null'] },
          coverUrl: { type: ['string', 'null'] },
          version: { type: 'string' },
          availability: { type: 'string', enum: ['available', 'missing', 'unavailable'] },
          source: { type: 'string', enum: ['local', 'qobuz', 'tidal', 'spotify', 'radio'] },
          availableOn: { type: 'array', items: { type: 'string' } },
          alternatives: { type: 'array', items: { $ref: '#/components/schemas/SourceRef' } },
          playability: { $ref: '#/components/schemas/Playability' },
        },
      },
      SearchSourceStatus: {
        type: 'object',
        required: ['source', 'status', 'ms'],
        properties: {
          source: { type: 'string', enum: ['local', 'qobuz', 'tidal', 'spotify'] },
          status: { type: 'string', enum: ['ok', 'timeout', 'error', 'unavailable'] },
          ms: { type: 'number' },
          error: { type: 'string' },
          counts: {
            type: 'object',
            properties: {
              artists: { type: 'number' },
              albums: { type: 'number' },
              tracks: { type: 'number' },
              playlists: { type: 'number' },
            },
          },
        },
      },
      SearchResponse: {
        type: 'object',
        required: ['data'],
        properties: {
          data: {
            type: 'object',
            required: ['artists', 'albums', 'tracks', 'playlists', 'sources'],
            properties: {
              artists: { type: 'array', items: { type: 'object' } },
              albums: { type: 'array', items: { type: 'object' } },
              tracks: { type: 'array', items: { $ref: '#/components/schemas/SearchTrack' } },
              playlists: { type: 'array', items: { type: 'object' } },
              sources: {
                type: 'array',
                items: { $ref: '#/components/schemas/SearchSourceStatus' },
              },
            },
          },
        },
      },
      Credentials: {
        type: 'object',
        required: ['username', 'password'],
        properties: {
          username: { type: 'string', minLength: 1 },
          password: { type: 'string', minLength: 8 },
        },
      },
      SetupCredentials: {
        type: 'object',
        required: ['username', 'password', 'setupCode'],
        properties: {
          username: { type: 'string', minLength: 1 },
          password: { type: 'string', minLength: 8 },
          setupCode: {
            type: 'string',
            description:
              'One-time code from the server log, setup-code.txt next to the database, or SETUP_CODE.',
          },
        },
      },
      AuthResult: {
        type: 'object',
        properties: {
          token: { type: 'string', description: 'Bearer token bound to a revocable session' },
          expiresAt: { type: 'integer', description: 'Session expiry (ms since epoch)' },
          user: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              username: { type: 'string' },
              role: { type: 'string', enum: ['admin', 'user'] },
            },
          },
        },
      },
      Session: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          createdAt: { type: 'integer' },
          expiresAt: { type: 'integer' },
          lastSeenAt: { type: 'integer', nullable: true },
          userAgent: { type: 'string', nullable: true },
          current: { type: 'boolean' },
        },
      },
      Album: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          artistName: { type: 'string' },
          year: { type: 'integer', nullable: true },
          trackCount: { type: 'integer' },
        },
      },
      Track: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          artistName: { type: 'string' },
          albumTitle: { type: 'string' },
          albumId: { type: 'string' },
          duration: { type: 'number' },
          format: { type: 'string' },
        },
      },
      Playlist: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          trackCount: { type: 'integer' },
        },
      },
      Pagination,
      Error: {
        type: 'object',
        properties: { error: { type: 'string' } },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Service health',
        security: [],
        responses: {
          200: ok('db status, last scan, provider state'),
          503: ok('degraded (DB unreachable)'),
        },
      },
    },
    '/health/live': {
      get: {
        tags: ['Health'],
        summary: 'Liveness probe (process is running; no database access)',
        security: [],
        responses: { 200: ok('status "ok" and uptime') },
      },
    },
    '/health/ready': {
      get: {
        tags: ['Health'],
        summary: 'Readiness probe (database open and migrated)',
        security: [],
        responses: {
          200: ok('status "ready", db schema version'),
          503: ok('status "not_ready" with the database error'),
        },
      },
    },
    '/auth/setup-status': {
      get: {
        tags: ['Auth'],
        summary: 'Whether the installation still needs its first (admin) account',
        security: [],
        responses: { 200: ok('{ needsSetup, setupCodeSource? }') },
      },
    },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Create the first admin account (setup mode only, needs the setup code)',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SetupCredentials' } },
          },
        },
        responses: {
          200: {
            description: 'Registered',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/AuthResult' } },
            },
          },
          400: {
            description: 'Validation error',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in, returns a JWT',
        security: [],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Credentials' } } },
        },
        responses: {
          200: {
            description: 'Authenticated',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/AuthResult' } },
            },
          },
          401: {
            description: 'Bad credentials',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke the current session (idempotent)',
        security: [],
        responses: { 200: ok('{ ok: true }') },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Current user with sessionId, or null when the token is not (or no longer) valid',
        security: [],
        responses: { 200: ok('user or null') },
      },
    },
    '/auth/sessions': {
      get: {
        tags: ['Auth'],
        summary: 'Active sessions of the current user',
        responses: {
          200: {
            description: 'Sessions',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    data: { type: 'array', items: { $ref: '#/components/schemas/Session' } },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/auth/sessions/{id}': {
      delete: {
        tags: ['Auth'],
        summary: 'Revoke one of your own sessions',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('{ ok, current }'), 404: ok('not your session') },
      },
    },
    '/auth/sessions/revoke-others': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke every session except the current one',
        responses: { 200: ok('{ revoked }') },
      },
    },
    '/auth/password': {
      post: {
        tags: ['Auth'],
        summary: 'Change own password (other sessions are revoked)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['currentPassword', 'newPassword'],
                properties: {
                  currentPassword: { type: 'string' },
                  newPassword: { type: 'string', minLength: 8 },
                },
              },
            },
          },
        },
        responses: { 200: ok('{ ok, revokedSessions }'), 403: ok('current password wrong') },
      },
    },
    '/auth/users': {
      get: {
        tags: ['Auth'],
        summary: 'List users (admin)',
        responses: { 200: ok('users'), 403: ok('admin role required') },
      },
    },
    '/auth/users/{id}/reset-password': {
      post: {
        tags: ['Auth'],
        summary: 'Set a new password for a user and revoke all their sessions (admin)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['password'],
                properties: { password: { type: 'string', minLength: 8 } },
              },
            },
          },
        },
        responses: { 200: ok('{ ok, revokedSessions }'), 403: ok('admin role required') },
      },
    },
    '/auth/users/{id}/revoke-sessions': {
      post: {
        tags: ['Auth'],
        summary: 'Sign a user out everywhere (admin)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('{ revoked }'), 403: ok('admin role required') },
      },
    },
    '/auth/stream-token': {
      get: {
        tags: ['Auth'],
        summary: 'Mint a short-lived stream token for media URLs',
        responses: { 200: ok('{ token }') },
      },
    },
    '/playback/session': {
      get: {
        tags: ['Playback'],
        summary:
          'Full playback session snapshot of one zone (queue with item ids, revision, state, controller)',
        parameters: [
          {
            name: 'X-Zone-Id',
            in: 'header',
            required: false,
            schema: { type: 'string' },
            description: 'Which room to read; the default zone when omitted (V10).',
          },
        ],
        responses: { 200: ok('PlaybackSnapshot'), 404: ok('unknown zone') },
      },
    },
    '/playback/outputs': {
      get: {
        tags: ['Playback'],
        summary:
          'What each output can really do (V11.1): formats, seek, next-track handover, ReplayGain, gapless',
        parameters: [
          {
            name: 'refresh',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'refresh=1 asks the devices again instead of using the cached answer.',
          },
        ],
        responses: { 200: ok('OutputCapabilities[]') },
      },
    },
    '/playback/audio-path': {
      get: {
        tags: ['Playback'],
        summary:
          'Where the music comes from, what happens on the way and where it comes out; steps the server cannot see say so (V11.4)',
        responses: { 200: ok('AudioPath') },
      },
    },
    '/playback/transitions': {
      get: {
        tags: ['Playback'],
        summary:
          'Recent track boundaries: how each was made, what was observed and what was measured',
        responses: { 200: ok('Transition[]') },
      },
      post: {
        tags: ['Playback'],
        summary:
          'A boundary made in a browser tab; stored as an observation, never as proof of gapless audio',
        responses: { 200: ok('{ id }') },
      },
    },
    '/playback/transitions/{id}/measurement': {
      post: {
        tags: ['Playback'],
        summary:
          'Attach a real measurement (recording) to one boundary — the only basis for "gapless verified" (admin)',
        responses: { 200: ok('Transition'), 404: ok('unknown transition') },
      },
    },
    '/playback/zones': {
      get: {
        tags: ['Playback'],
        summary: 'Every room with its own queue, transport and volume (V10)',
        responses: { 200: ok('Zone[] with state, track, queueLength, queueIndex, volume') },
      },
      post: {
        tags: ['Playback'],
        summary: 'Create a room on an output device (admin). One device belongs to one room.',
        responses: { 201: ok('Zone'), 409: ok('that device already plays in another room') },
      },
    },
    '/playback/zones/{id}': {
      patch: {
        tags: ['Playback'],
        summary: 'Rename a room (admin)',
        responses: { 200: ok('Zone'), 404: ok('unknown zone') },
      },
      delete: {
        tags: ['Playback'],
        summary: 'Remove a room and what it was playing (admin); the browser room stays',
        responses: { 200: ok('{ ok: true }'), 400: ok('the browser room cannot be removed') },
      },
    },
    '/playback/queue/set': {
      post: {
        tags: ['Playback'],
        summary:
          'Replace the household queue and start an item. Needs X-Client-Id; commandId makes it idempotent.',
        parameters: [
          { name: 'X-Client-Id', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: ok('PlaybackSnapshot'),
          426: ok('page is outdated: reload'),
        },
      },
    },
    '/playback/queue/add': {
      post: {
        tags: ['Playback'],
        summary:
          'Add one track or a whole album to the queue; position=next puts it straight after the current item',
        parameters: [
          { name: 'X-Client-Id', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('PlaybackSnapshot') },
      },
    },
    '/playback/queue/remove': {
      post: {
        tags: ['Playback'],
        summary:
          'Remove one occurrence by itemId (expectedRevision → 409 StaleRevision with snapshot)',
        parameters: [
          { name: 'X-Client-Id', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: ok('PlaybackSnapshot'),
          409: ok('StaleRevision: { revision, data: PlaybackSnapshot }'),
        },
      },
    },
    '/playback/queue/move': {
      post: {
        tags: ['Playback'],
        summary: 'Move one occurrence by itemId to an index (expectedRevision → 409)',
        parameters: [
          { name: 'X-Client-Id', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('PlaybackSnapshot'), 409: ok('StaleRevision') },
      },
    },
    '/playback/queue/play': {
      post: {
        tags: ['Playback'],
        summary: 'Make one occurrence current and start it',
        parameters: [
          { name: 'X-Client-Id', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('PlaybackSnapshot'), 404: ok('item gone; snapshot in data') },
      },
    },
    '/playback/queue/clear': {
      post: {
        tags: ['Playback'],
        summary: 'Drop upcoming items; the current track finishes (compare /playback/stop)',
        parameters: [
          { name: 'X-Client-Id', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('PlaybackSnapshot') },
      },
    },
    '/playback/next': {
      post: {
        tags: ['Playback'],
        summary: 'Advance the session (server applies shuffle/repeat)',
        parameters: [
          { name: 'X-Client-Id', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('PlaybackSnapshot') },
      },
    },
    '/playback/previous': {
      post: {
        tags: ['Playback'],
        summary: 'Step back one occurrence',
        parameters: [
          { name: 'X-Client-Id', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('PlaybackSnapshot') },
      },
    },
    '/playback/seek': {
      post: {
        tags: ['Playback'],
        summary: 'Jump inside the current track; 409 when the output has no Seek',
        parameters: [
          { name: 'X-Client-Id', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: ok('PlaybackSnapshot'),
          409: ok('SeekUnsupported; snapshot in data'),
          502: ok('SeekFailed; the output refused'),
        },
      },
    },
    '/playback/progress': {
      post: {
        tags: ['Playback'],
        summary:
          'A browser that plays audio itself confirms it is still playing (V05); credits listened time',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['position'],
                properties: {
                  itemId: { type: 'string', nullable: true },
                  position: { type: 'number', description: 'Seconds into the track' },
                },
              },
            },
          },
        },
        responses: { 200: { description: '{ accepted: boolean, reason?: "stale-item" }' } },
      },
    },
    '/history/tracks': {
      get: {
        tags: ['History'],
        summary: 'Qualified listens, newest first; played_at is ISO-8601 or null when unknown',
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', maximum: 100 } },
        ],
        responses: { 200: { description: 'data[] + meta { page, limit, total, totalPages }' } },
      },
    },
    '/history/stats': {
      get: {
        tags: ['History'],
        summary: 'Local listening statistics for the last N days (0 = all time)',
        parameters: [{ name: 'days', in: 'query', schema: { type: 'integer', minimum: 0 } }],
        responses: {
          200: {
            description:
              '{ days, listens, listenedMs, distinctTracks, topTracks[], topArtists[], bySource[] }',
          },
        },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary:
          'Sliding renewal: a fresh token and a new 30-day horizon for the current session (V08.4)',
        responses: {
          200: { description: '{ token, expiresAt }' },
          401: { description: 'Session revoked or expired' },
        },
      },
    },
    '/health/diagnostics': {
      get: {
        tags: ['Health'],
        summary:
          'Admin diagnostics export: versions, schema, scan and playback state, provider status, recent warnings. Redacted: no tokens, passwords or full paths.',
        responses: {
          200: { description: 'Diagnostics document' },
          403: { description: 'Admin only' },
        },
      },
    },
    '/providers/search': {
      get: {
        tags: ['Search'],
        summary:
          'Unified search across sources, edition-aware, with per-track playability, alternatives and per-source status (V07)',
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
          {
            name: 'sources',
            in: 'query',
            schema: { type: 'string' },
            description:
              'Comma list: local,qobuz,tidal,spotify. Left out: every active source. Empty or without a known source: 400, nothing is searched',
          },
          { name: 'quality', in: 'query', schema: { type: 'string', enum: ['lossless', 'hires'] } },
          {
            name: 'format',
            in: 'query',
            schema: { type: 'string' },
            description: 'Local container format, e.g. flac',
          },
          { name: 'limit', in: 'query', schema: { type: 'integer', maximum: 50 } },
        ],
        responses: {
          200: {
            description:
              'SearchResults: artists/albums/tracks/playlists with version, availableOn, alternatives[] (each with its own id, quality and playability), playability; sources[] with ok|timeout|error|unavailable. Quality filters judge each source separately; for Qobuz and Tidal lossless means what the source offers, not what the speaker receives',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/SearchResponse' } },
            },
          },
          400: { description: 'sources names no searchable source' },
        },
      },
    },
    '/library/search': {
      get: {
        tags: ['Search'],
        summary: 'Ranked local search (exact, prefix, contains) with quality/format filters',
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', maximum: 50 } },
          { name: 'quality', in: 'query', schema: { type: 'string', enum: ['lossless', 'hires'] } },
          { name: 'format', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: { description: '{ artists[], albums[], tracks[] } incl. availability' } },
      },
    },
    '/library/scan': {
      post: {
        tags: ['Library'],
        summary: 'Start a library scan (admin); ?force=true re-reads unchanged files',
        parameters: [{ name: 'force', in: 'query', schema: { type: 'boolean' } }],
        responses: { 200: { description: 'ScanStatus' } },
      },
    },
    '/library/scan/runs': {
      get: {
        tags: ['Library'],
        summary: 'Recorded scan runs, newest first (V06.3)',
        parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', maximum: 100 } }],
        responses: { 200: { description: 'ScanRun[]' } },
      },
    },
    '/library/missing': {
      get: {
        tags: ['Library'],
        summary:
          'Tracks whose file disappeared, with candidate matches (never merged automatically)',
        responses: { 200: { description: 'MissingTrack[] + meta.total' } },
      },
    },
    '/library/missing/{id}/relink': {
      post: {
        tags: ['Library'],
        summary:
          'Admin: move a missing track’s playlist positions, favorite and history to an available track',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['targetTrackId'],
                properties: { targetTrackId: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: { description: '{ playlistRefs, favorites, sessions }' },
          404: { description: 'Not found' },
        },
      },
    },
    '/library/missing/purge': {
      post: {
        tags: ['Library'],
        summary:
          'Admin: delete missing tracks (all, or the given ids); the only deletion the scanner ever does',
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { ids: { type: 'array', items: { type: 'string' } } },
              },
            },
          },
        },
        responses: { 200: { description: '{ purged }' } },
      },
    },
    '/library/albums': {
      get: {
        tags: ['Library'],
        summary: 'List albums (paginated), with optional Focus sort and filters',
        parameters: [...pageParams, ...focusParams],
        responses: {
          200: {
            description: 'Albums page',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    data: { type: 'array', items: { $ref: '#/components/schemas/Album' } },
                    meta: { $ref: '#/components/schemas/Pagination' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/library/albums/facets': {
      get: {
        tags: ['Library'],
        summary: 'Focus facet counts for albums',
        description:
          "Every facet value with the number of albums it would give, counted with all filters except the facet's own.",
        parameters: focusParams,
        responses: {
          200: ok(
            '{ total, genre, decade, format, quality, source, label, composer, favorite, unplayed }',
          ),
        },
      },
    },
    '/library/albums/{id}': {
      get: {
        tags: ['Library'],
        summary: 'Album detail + tracks',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('album with tracks'), 404: ok('not found') },
      },
      delete: {
        tags: ['Library'],
        summary: 'Remove a Qobuz album from the library (never a local one)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('{ ok }'), 404: ok('no Qobuz album with that id') },
      },
    },
    '/library/artists': {
      get: {
        tags: ['Library'],
        summary: 'List artists (paginated); Focus filters select artists by their albums',
        parameters: [...pageParams, ...focusParams],
        responses: { 200: ok('artists page') },
      },
    },
    '/library/tracks': {
      get: {
        tags: ['Library'],
        summary: 'List tracks (paginated), with optional Focus sort and filters',
        parameters: [...pageParams, ...focusParams],
        responses: { 200: ok('tracks page') },
      },
    },
    '/library/artists/{id}/tracks': {
      get: {
        tags: ['Library'],
        summary: 'Every available track of one artist, ordered by album, disc and track',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('Track[]') },
      },
    },
    '/library/tracks/{id}/stream': {
      get: {
        tags: ['Library'],
        summary: 'Stream a track (HTTP range supported)',
        security: [{ bearerAuth: [] }, { streamToken: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: ok('full body'),
          206: ok('partial (range)'),
          416: ok('range not satisfiable'),
        },
      },
    },
    '/library/covers/fetch': {
      post: {
        tags: ['Library'],
        summary: 'Fetch missing cover art from MusicBrainz / Cover Art Archive',
        responses: { 200: ok('fetch status') },
      },
    },
    '/playlists': {
      get: { tags: ['Playlists'], summary: 'List playlists', responses: { 200: ok('playlists') } },
      post: {
        tags: ['Playlists'],
        summary: 'Create a playlist',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name'],
                properties: {
                  name: { type: 'string', minLength: 1 },
                  description: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Created',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Playlist' } } },
          },
        },
      },
    },
    '/playlists/{id}': {
      get: {
        tags: ['Playlists'],
        summary: 'Playlist detail + tracks',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('playlist'), 404: ok('not found') },
      },
      delete: {
        tags: ['Playlists'],
        summary: 'Delete a playlist',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('deleted') },
      },
    },
    '/playlists/{id}/tracks': {
      get: {
        tags: ['Playlists'],
        summary: 'Playlist items, including ones that cannot be played right now',
        description:
          'Every item carries playlistItemId, source, a metadata snapshot and availability ' +
          "('available' | 'missing' | 'unavailable') with a reason. Nothing is dropped: an " +
          'item whose file or provider is unavailable keeps its snapshot. No stream URL is ' +
          'returned; those are resolved at playback.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('items'), 404: ok('not found') },
      },
      post: {
        tags: ['Playlists'],
        summary: 'Add a track to a playlist (local or external source)',
        description:
          'A local id is snapshotted from the library. An external id (qobuz:…, radio:…) has ' +
          'no local row, so title and artistName are required; the server stores that snapshot.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['trackId'],
                properties: {
                  trackId: { type: 'string', minLength: 1 },
                  title: { type: 'string' },
                  artistName: { type: 'string' },
                  albumTitle: { type: 'string' },
                  albumId: { type: 'string', nullable: true },
                  duration: { type: 'number', nullable: true },
                  coverUrl: { type: 'string', nullable: true },
                  format: { type: 'string', nullable: true },
                },
              },
            },
          },
        },
        responses: {
          200: ok('added'),
          400: ok('an external track without title/artistName'),
          404: ok('unknown local track'),
        },
      },
    },
    '/playlists/{id}/reorder': {
      post: {
        tags: ['Playlists'],
        summary: 'Reorder playlist items',
        description:
          'itemIds is exact (two copies of one track are separate items); trackIds is accepted ' +
          'for older clients. Items the caller leaves out keep their relative order at the end.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  itemIds: { type: 'array', items: { type: 'string' } },
                  trackIds: { type: 'array', items: { type: 'string' } },
                },
              },
            },
          },
        },
        responses: { 200: ok('reordered'), 400: ok('neither itemIds nor trackIds') },
      },
    },
    '/playlists/{id}/export': {
      get: {
        tags: ['Playlists'],
        summary: 'Export as M3U (local items only)',
        description:
          'An M3U line is a path or a fixed URL, which an external item does not have: those ' +
          'are written as comments and counted in the X-Playlist-Export-Skipped header.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('an M3U file') },
      },
    },
    '/recommendations/mix': {
      get: {
        tags: ['Playlists'],
        summary: 'A mix from this server alone, no external account needed',
        description:
          'Every item carries the basis that put it there; meta.basis says what the mix as a ' +
          'whole was built from and meta.personalised is false when the listener switched the ' +
          'personal basis off. Tracks whose file is missing are left out.',
        parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', maximum: 100 } }],
        responses: { 200: ok('mix items') },
      },
    },
    '/playback/sleep': {
      get: {
        tags: ['Playback'],
        summary: "A room's sleep timer",
        description:
          'The timer runs on the server, so it fires with every client closed. The zone comes ' +
          'from X-Zone-Id, the body or the device, like every playback call.',
        responses: { 200: ok('the timer, or null') },
      },
      post: {
        tags: ['Playback'],
        summary: 'Set a sleep timer for this room',
        description:
          "'in' needs minutes; 'endOfTrack', 'endOfAlbum' and 'endOfQueue' are set against what " +
          'is playing now and answer 409 when the room is silent.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['mode'],
                properties: {
                  mode: {
                    type: 'string',
                    enum: ['in', 'endOfTrack', 'endOfAlbum', 'endOfQueue'],
                  },
                  minutes: { type: 'integer', minimum: 1, maximum: 720 },
                },
              },
            },
          },
        },
        responses: {
          200: ok('the timer'),
          409: ok('no minutes, or nothing playing to stop after'),
        },
      },
      delete: {
        tags: ['Playback'],
        summary: "Cancel this room's sleep timer",
        responses: { 200: ok('cancelled') },
      },
    },
    '/recommendations/mix/save': {
      post: {
        tags: ['Playlists'],
        summary: 'Keep a mix as an ordinary playlist',
        description:
          'A mix is generated per request; saving turns it into a playlist owned by the caller, ' +
          'with a snapshot per item. Without trackIds a fresh mix is generated and saved.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  trackIds: { type: 'array', items: { type: 'string' } },
                  limit: { type: 'integer', maximum: 100 },
                },
              },
            },
          },
        },
        responses: { 201: ok('the playlist'), 409: ok('nothing playable to save') },
      },
    },
    '/recommendations/settings': {
      get: {
        tags: ['Playlists'],
        summary: "What this listener's recommendations may be built from",
        responses: { 200: ok('useHistory / useFavorites') },
      },
      patch: {
        tags: ['Playlists'],
        summary: 'Switch the personal basis of recommendations on or off',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  useHistory: { type: 'boolean' },
                  useFavorites: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: { 200: ok('the stored setting'), 400: ok('an empty body') },
      },
    },
    '/library/artists/{id}/bio': {
      get: {
        tags: ['Library'],
        summary: 'Artist biography with source and licence',
        description:
          'Wikipedia via the MusicBrainz id (url-relation → Wikidata → article, nl then en), ' +
          'Last.fm as fallback. Cached a month; a miss is cached three days. Always carries ' +
          'source, url and licence (CC BY-SA).',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('biography or null'), 404: ok('unknown artist') },
      },
    },
    '/library/artists/{id}/discography': {
      get: {
        tags: ['Library'],
        summary: 'Albums, singles & EPs, compilations and appearances',
        description:
          'Singles & EPs: at most six tracks and under thirty minutes (heuristic). ' +
          '"appearsOn" comes from the credits and carries the roles held.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('discography'), 404: ok('unknown artist') },
      },
    },
    '/library/artists/{id}/top-tracks': {
      get: {
        tags: ['Library'],
        summary: "This listener's most played tracks by the artist (personal)",
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('top tracks'), 404: ok('unknown artist') },
      },
    },
    '/library/albums/{id}/credits': {
      get: {
        tags: ['Library'],
        summary: 'People on an album, grouped by role',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('credits by role'), 404: ok('unknown album') },
      },
    },
    '/library/albums/{id}/versions': {
      get: {
        tags: ['Library'],
        summary: 'Other editions in the library and the same album on Qobuz',
        description:
          'Local: same release group, or same artist and title with another edition key. ' +
          'Qobuz: matched on artist and title, with its best quality. sources.qobuz says ' +
          'when Qobuz was not asked or did not answer.',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'streaming', in: 'query', schema: { type: 'boolean' } },
        ],
        responses: { 200: ok('versions'), 404: ok('unknown album') },
      },
    },
    '/smart-playlists': {
      get: {
        tags: ['Smart playlists'],
        summary: 'Your smart playlists and shared ones',
        responses: { 200: ok('smart playlists, each with its parsed definition') },
      },
      post: {
        tags: ['Smart playlists'],
        summary: 'Create a smart playlist: a stored Focus question (R05.3)',
        description:
          'Send `definition` ({ groups: Focus query strings ORed together, sort?, order?, limit? ≤ 1000 }) or, from an older client, six-field `rules` (one group).',
        responses: { 201: ok('created'), 400: ok('neither rules nor a valid definition') },
      },
    },
    '/smart-playlists/{id}': {
      patch: {
        tags: ['Smart playlists'],
        summary: 'Rename, share, or change the definition (owner only)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('updated'), 404: ok('not yours') },
      },
      delete: {
        tags: ['Smart playlists'],
        summary: 'Delete (owner only)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('{ ok }'), 404: ok('not yours') },
      },
    },
    '/smart-playlists/{id}/tracks': {
      get: {
        tags: ['Smart playlists'],
        summary: "The playlist's tracks, evaluated now with the owner's listening data",
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: ok('Track[]'),
          404: ok('not visible'),
          500: ok('stored rules unreadable'),
        },
      },
    },
    '/bookmarks': {
      get: {
        tags: ['Bookmarks'],
        summary: 'Your bookmarks: named Focus questions (R05.3)',
        responses: { 200: ok('{ id, name, path, query, createdAt }[]') },
      },
      post: {
        tags: ['Bookmarks'],
        summary: 'Save a Focus question; the query is normalized to Focus keys',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'path', 'query'],
                properties: {
                  name: { type: 'string', minLength: 1, maxLength: 120 },
                  path: { type: 'string', enum: ['/albums', '/artists', '/tracks'] },
                  query: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 201: ok('bookmark'), 400: ok('invalid') },
      },
    },
    '/bookmarks/{id}': {
      patch: {
        tags: ['Bookmarks'],
        summary: 'Rename a bookmark',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('bookmark'), 404: ok('not yours') },
      },
      delete: {
        tags: ['Bookmarks'],
        summary: 'Delete a bookmark',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('{ ok }'), 404: ok('not yours') },
      },
    },
    '/history/favorites/ids': {
      get: {
        tags: ['Favorites'],
        summary: 'Every favourite id of one type — fills the hearts of a whole list (R06.3)',
        parameters: [
          {
            name: 'type',
            in: 'query',
            required: true,
            schema: { type: 'string', enum: ['track', 'album', 'artist', 'station'] },
          },
        ],
        responses: { 200: ok('string[]'), 400: ok('unknown type') },
      },
    },
    '/ratings': {
      get: {
        tags: ['Ratings'],
        summary: 'Your ratings of one type, as { itemId: stars } (R06.4)',
        parameters: [
          {
            name: 'type',
            in: 'query',
            required: true,
            schema: { type: 'string', enum: ['track', 'album'] },
          },
        ],
        responses: { 200: ok('{ [id]: 1–5 }'), 400: ok('unknown type') },
      },
      put: {
        tags: ['Ratings'],
        summary: 'Rate a track or album 1–5; rating null clears it',
        responses: {
          200: ok('{ itemType, itemId, rating }'),
          400: ok('invalid'),
          404: ok('unknown item'),
        },
      },
    },
    '/playback/radio': {
      get: {
        tags: ['Playback'],
        summary: "This zone's radio (R08.1): on/off, seed, and why each pick was chosen",
        responses: { 200: ok('{ enabled, seed, reasons }') },
      },
      post: {
        tags: ['Playback'],
        summary: 'Radio on or off; on without a seed follows what is playing',
        responses: { 200: ok('{ enabled, seed, reasons }') },
      },
    },
    '/playback/radio/start': {
      post: {
        tags: ['Playback'],
        summary: 'Start radio from an artist, album, track, genre or tag: ten picks with reasons',
        responses: {
          200: ok('{ radio, tracks: Track & { why }[] }'),
          404: ok('unknown seed'),
          409: ok('nothing in the library is close enough'),
        },
      },
    },
    '/playback/transfer': {
      post: {
        tags: ['Playback'],
        summary:
          'Move the music of this room (X-Zone-Id) to another room (R09.2): queue, track, position, shuffle, repeat and radio go along; this room stops',
        responses: {
          200: ok('{ from, to, trackId, position, resumedAtPosition, note? }'),
          404: ok('unknown room'),
          409: ok('same room, nothing queued, or the target is a browser / Spotify Connect room'),
        },
      },
    },
    '/control/rooms': {
      get: {
        tags: ['Control'],
        summary:
          'Rooms with what plays in them (simple commands for Homey/Grok/Jarvis; works with an API key)',
        responses: { 200: ok('{ id, name, speaker, state, track, volume }[]') },
      },
    },
    '/control/playlists': {
      get: {
        tags: ['Control'],
        summary: 'Your playlists and smart playlists by name',
        responses: { 200: ok('{ id, name, trackCount, kind }[]') },
      },
    },
    '/control/play': {
      post: {
        tags: ['Control'],
        summary:
          'Play a playlist, album or artist in a room, by name (no case or accents needed): { room?, playlist? | album? (+artist?) | artist?, shuffle?, source? }. source "spotify" plays it from Spotify on the speaker through Spotify Connect',
        responses: {
          200: ok('{ room, playing, tracks, first }'),
          400: ok('no room given and more than one speaker room'),
          404: ok('unknown room/playlist/album/artist; options lists what exists'),
          409: ok('ambiguous name, browser room, room in a Sonos group, or nothing playable'),
        },
      },
    },
    '/control/pause': {
      post: {
        tags: ['Control'],
        summary: 'Pause a room (session and speaker): { room? }',
        responses: { 200: ok('{ room, state }') },
      },
    },
    '/control/resume': {
      post: {
        tags: ['Control'],
        summary: 'Resume a room; a stopped room starts its current track again: { room? }',
        responses: { 200: ok('{ room, state, track }') },
      },
    },
    '/control/stop': {
      post: {
        tags: ['Control'],
        summary: 'Stop a room and its speaker: { room? }',
        responses: { 200: ok('{ room, state }') },
      },
    },
    '/control/next': {
      post: {
        tags: ['Control'],
        summary: 'Next track in a room: { room? }',
        responses: { 200: ok('{ room, track }') },
      },
    },
    '/control/previous': {
      post: {
        tags: ['Control'],
        summary: 'Previous track in a room: { room? }',
        responses: { 200: ok('{ room, track }') },
      },
    },
    '/control/volume': {
      post: {
        tags: ['Control'],
        summary: 'Set the volume of a room and its speaker: { room?, volume 0..100 }',
        responses: { 200: ok('{ room, volume }') },
      },
    },
    '/control/now-playing': {
      get: {
        tags: ['Control'],
        summary: 'What plays in a room: ?room=',
        responses: { 200: ok('{ room, state, track, position, volume }') },
      },
    },
    '/auth/api-keys': {
      get: {
        tags: ['Auth'],
        summary: 'Your API keys (name, prefix, created, last used); never the key itself',
        responses: { 200: ok('ApiKey[]') },
      },
      post: {
        tags: ['Auth'],
        summary:
          'Make an API key for an assistant or automation (Grok, Jarvis, Homey). The key is returned once. Send it as "Authorization: Bearer as_…" or "X-API-Key: as_…". A key controls /api/playback and reads library, playlists, Home and provider search; nothing else, no admin actions.',
        responses: { 201: ok('ApiKey & { key }'), 400: ok('no name, or too many keys') },
      },
    },
    '/auth/api-keys/{id}': {
      delete: {
        tags: ['Auth'],
        summary: 'Revoke one of your API keys; it stops working at once',
        responses: { 200: ok('{ ok: true }'), 404: ok('no such key of yours') },
      },
    },
    '/playback/zones/{id}/leveling': {
      put: {
        tags: ['Playback'],
        summary:
          "Volume leveling on the speaker path for one room (R10.2, admin): 'auto' | 'off' | 'track' | 'album'",
        responses: { 200: ok('{ zoneId, leveling }'), 404: ok('unknown room') },
      },
    },
    '/playback/transcodes': {
      get: {
        tags: ['Playback'],
        summary:
          'Conversions for speakers (R10.1, admin): running and recent, with CPU time and peak memory per ffmpeg',
        responses: { 200: ok('{ active: TranscodeRun[], recent: TranscodeRun[] }') },
      },
    },
    '/playback/group': {
      post: {
        tags: ['Playback'],
        summary:
          'Let another Sonos room (memberZoneId) play along with this one (X-Zone-Id), in sync (R09.1); the member’s own music stops',
        responses: {
          200: ok('{ groupable, groupedWith, groupMembers } of the leading room'),
          404: ok('unknown room'),
          409: ok('not a Sonos room, the same room, or the member leads its own group'),
          502: ok('the speaker did not join'),
        },
      },
    },
    '/playback/ungroup': {
      post: {
        tags: ['Playback'],
        summary: 'Take a room (memberZoneId) out of its Sonos group; it stands alone, silent',
        responses: {
          200: ok('{ groupable, groupedWith, groupMembers }'),
          409: ok('not in a group'),
          502: ok('the speaker did not leave'),
        },
      },
    },
    '/home': {
      get: {
        tags: ['Home'],
        summary:
          'Home (R08.2): continue listening (with position), new in the library, genres for you, today’s mix',
        responses: { 200: ok('{ continueListening, newInLibrary, genresForYou, dailyMix }') },
      },
    },
    '/tags': {
      get: {
        tags: ['Tags'],
        summary: "Your tags, then the household's shared ones (R06.1)",
        responses: { 200: ok('{ id, name, shared, mine, ownerName, itemCount, counts }[]') },
      },
      post: {
        tags: ['Tags'],
        summary: 'Create a tag (name unique per person, case-insensitive)',
        responses: { 201: ok('tag'), 409: ok('you already have a tag with that name') },
      },
    },
    '/tags/on/{itemType}/{itemId}': {
      get: {
        tags: ['Tags'],
        summary: 'The tags you can see on one album, artist, track or playlist',
        parameters: [
          {
            name: 'itemType',
            in: 'path',
            required: true,
            schema: { type: 'string', enum: ['album', 'artist', 'track', 'playlist'] },
          },
          { name: 'itemId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('tags') },
      },
    },
    '/tags/{id}': {
      get: {
        tags: ['Tags'],
        summary: 'A tag with its albums, artists, tracks and (visible) playlists',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('tag with items'), 404: ok('not yours and not shared') },
      },
      patch: {
        tags: ['Tags'],
        summary: 'Rename or share (owner only)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('tag'), 404: ok('not yours'), 409: ok('name taken') },
      },
      delete: {
        tags: ['Tags'],
        summary: 'Delete with its items (owner only)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('{ ok }'), 404: ok('not yours') },
      },
    },
    '/tags/{id}/tracks': {
      get: {
        tags: ['Tags'],
        summary: 'Every playable track the tag stands for: its tracks, albums and artists',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('Track[]'), 404: ok('not visible') },
      },
    },
    '/tags/{id}/items': {
      post: {
        tags: ['Tags'],
        summary: 'Tag an item (idempotent; owner only)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 201: ok('tag'), 404: ok('tag not yours, or unknown item') },
      },
    },
    '/tags/{id}/items/{itemType}/{itemId}': {
      delete: {
        tags: ['Tags'],
        summary: 'Untag an item (owner only)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'itemType', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'itemId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('tag'), 404: ok('not yours') },
      },
    },
    '/library/qobuz/albums/{id}': {
      post: {
        tags: ['Library'],
        summary: 'Add a Qobuz album to the library (R07.1); adding again refreshes its snapshot',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          201: ok('{ albumId, title, artistName, trackCount }'),
          404: ok('unknown on Qobuz'),
          409: ok('Qobuz does not stream it'),
        },
      },
    },
    '/library/qobuz/tracks/{id}': {
      post: {
        tags: ['Library'],
        summary: 'Add one Qobuz track, with an album row holding the tracks you added',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 201: ok('{ albumId, title, artistName, trackCount }'), 409: ok('withdrawn') },
      },
    },
    '/library/qobuz/sync': {
      get: {
        tags: ['Library'],
        summary: 'Library ⇄ Qobuz favourites (R07.2): last sync and albums waiting for a decision',
        responses: { 200: ok('{ last, waiting }') },
      },
      post: {
        tags: ['Library'],
        summary: 'Sync with the Qobuz favourites now',
        responses: { 200: ok('{ last, waiting }'), 409: ok('not signed in to Qobuz') },
      },
    },
    '/library/qobuz/sync/{id}': {
      post: {
        tags: ['Library'],
        summary: 'Removed from the Qobuz favourites: remove from the library too, or keep it',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: ok('{ last, waiting }'),
          400: ok('decision must be remove or keep'),
          404: ok('nothing waits'),
        },
      },
    },
    '/library/qobuz/in-library': {
      get: {
        tags: ['Library'],
        summary: 'Which of these Qobuz album ids are in the library',
        parameters: [{ name: 'ids', in: 'query', schema: { type: 'string' } }],
        responses: { 200: ok('string[] (qobuz:…)') },
      },
    },
    '/library/composers': {
      get: {
        tags: ['Library'],
        summary: 'Composers, from the composer credits',
        responses: { 200: ok('composers with work, album and track counts') },
      },
    },
    '/library/composers/{id}': {
      get: {
        tags: ['Library'],
        summary: "A composer's works, each with its recordings in the library",
        description: 'Tracks without a work tag are listed under work: null, not dropped.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('works'), 404: ok('composed nothing in the library') },
      },
    },
    '/library/identify': {
      post: {
        tags: ['Library'],
        summary: 'Look up albums without a MusicBrainz id (admin)',
        description:
          'Background job behind one shared request per second. An album is linked only when ' +
          'exactly one candidate agrees on artist, title and track count; everything else ' +
          'becomes a doubtful case for an admin, because a wrong id travels into every page ' +
          'and match built on it.',
        responses: { 200: ok('job status'), 403: ok('not an admin') },
      },
    },
    '/library/identify/status': {
      get: {
        tags: ['Library'],
        summary: 'Progress of the identification job',
        responses: { 200: ok('linked / doubtful / notFound counts') },
      },
    },
    '/library/identify/doubtful': {
      get: {
        tags: ['Library'],
        summary: 'Albums waiting for a human decision, with their candidates (admin)',
        responses: { 200: ok('albums with candidates'), 403: ok('not an admin') },
      },
    },
    '/library/identify/{albumId}': {
      post: {
        tags: ['Library'],
        summary: 'Link one album to a release by hand (admin)',
        description: 'The release is looked up before it is stored, so a typed id is checked too.',
        parameters: [{ name: 'albumId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['mbid'],
                properties: { mbid: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: ok('linked'),
          404: ok('unknown album'),
          422: ok('MusicBrainz does not know that release'),
        },
      },
      delete: {
        tags: ['Library'],
        summary: '"None of these": drop the candidates, album stays unidentified (admin)',
        parameters: [{ name: 'albumId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('dismissed') },
      },
    },
    '/providers': {
      get: {
        tags: ['Providers'],
        summary: 'Provider status (configured / available / authenticated)',
        responses: { 200: ok('per-provider status') },
      },
    },
    '/devices': {
      get: {
        tags: ['Devices'],
        summary: 'Discovered output devices (DLNA / Sonos)',
        responses: { 200: ok('devices') },
      },
    },
  },
} as const;

export type OpenApiSpec = typeof openApiSpec;
