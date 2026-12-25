import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { logger } from '../logger.js';
import { loggablePath } from './requestLogger.js';

const LIBRARY_MEDIA = /^\/api\/library\/(tracks|albums|artists)\/[^/]+\/(stream|cover|image)$/;

/**
 * Requests the global limit does not count: the covers and audio of the own
 * library (a page of albums is a hundred covers), the live Spotify stream a
 * speaker holds open, status polls, and the app's own files. The test used
 * to be "the path contains /stream, /cover, /image or /status", which also
 * exempted routes that call Qobuz or a radio directory on every hit (S04).
 */
export function skipsGlobalLimit(path: string): boolean {
  return (
    LIBRARY_MEDIA.test(path) ||
    path === '/api/librespot/stream' ||
    path.endsWith('/status') ||
    path.startsWith('/assets/')
  );
}

/** Per minute, for who has no valid login, counted per address. */
export const ANONYMOUS_LIMIT = 100;
/** Per minute, for an API key (an assistant), counted per key. */
export const API_KEY_LIMIT = 100;
/**
 * Per minute, for a signed-in device, counted per session. Opening the app
 * takes some twenty requests and scrolling a library of 11 000 tracks to the
 * end more than a hundred, so 100 per address stopped ordinary use. An
 * address says little here as well: every device behind one router, proxy or
 * tunnel can share it.
 */
export const SESSION_LIMIT = 600;

/** Needs attachUser to have run: a token that is not valid counts as none. */
function limitFor(req: Request): number {
  if (req.apiKeyId) return API_KEY_LIMIT;
  return req.sessionId ? SESSION_LIMIT : ANONYMOUS_LIMIT;
}

function limitKey(req: Request): string {
  if (req.apiKeyId) return `key:${req.apiKeyId}`;
  if (req.sessionId) return `session:${req.sessionId}`;
  return `address:${ipKeyGenerator(req.ip ?? '')}`;
}

// Global: see the limits above, except what skipsGlobalLimit names.
export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: limitFor,
  keyGenerator: limitKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later' },
  handler: (req, res, _next, options) => {
    // Once per window: enough to explain a 429 later, and a flood does not
    // fill the log. The session id is not a credential.
    const { used, limit, key } = (
      req as Request & { rateLimit: { used: number; limit: number; key: string } }
    ).rateLimit;
    if (used === limit + 1)
      logger.warn(
        `Rate limit: ${key} passed ${limit} requests per minute (${req.method} ${loggablePath(req)})`,
      );
    res.status(options.statusCode).json(options.message);
  },
  skip: (req) => skipsGlobalLimit(req.path),
});

// Auth login: max 10 FAILED attempts per 15 minutes per IP. Successful logins
// are not counted, so a household that signs in on several devices in a row
// is not locked out while a password guesser still is.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'TooManyRequests',
    message: 'Too many login attempts, try again in 15 minutes',
  },
});

// Setup registration: max 10 failed attempts per hour per IP. The setup code
// has 2^32 possibilities, so this makes guessing it impractical while still
// forgiving a few typos.
export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'TooManyRequests', message: 'Too many setup attempts, try again later' },
});
