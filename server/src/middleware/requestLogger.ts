import { type Request, type Response, type NextFunction } from 'express';
import { logger } from '../logger.js';
import { randomBytes } from 'crypto';

/** The address as it may be logged: an API key in it (/mcp/as_…) is left out. */
export function loggablePath(req: Request): string {
  return req.originalUrl.split('?')[0].replace(/\/as_[\w-]+/g, '/as_…');
}

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  const requestId = randomBytes(4).toString('hex');
  req.requestId = requestId;

  res.on('finish', () => {
    const duration = Date.now() - start;
    const status = res.statusCode;

    // Skip noisy endpoints
    if (req.path.includes('/covers/fetch/status') || req.path.includes('/scan/status')) return;

    const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
    const path = loggablePath(req);
    const msg = `${req.method} ${path} ${status} ${duration}ms`;

    if (level === 'error') logger.error(`[${requestId}] ${msg}`);
    else if (level === 'warn') logger.warn(`[${requestId}] ${msg}`);
    else if (duration > 1000) logger.info(`[${requestId}] ${msg} (slow)`);
    else logger.debug(`[${requestId}] ${msg}`);
  });

  next();
}
