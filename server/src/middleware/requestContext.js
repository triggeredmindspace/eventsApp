import { randomUUID } from 'node:crypto';

// Only accept upstream request IDs that look like IDs, so a caller cannot
// inject arbitrary content into our logs or response headers.
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Assigns a request ID (reusing a well-formed X-Request-Id from upstream so
 * logs can be correlated across services), attaches a request-scoped logger
 * and writes one access-log line per request.
 *
 * Bodies and query strings are deliberately not logged: they can contain
 * personal data.
 */
export function requestContext(logger, { quietPaths = [] } = {}) {
  return (req, res, next) => {
    const incoming = req.get('x-request-id');
    req.id = incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();
    req.log = logger.child({ requestId: req.id });
    res.set('X-Request-Id', req.id);

    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const level = quietPaths.includes(req.path) && res.statusCode < 400 ? 'debug' : 'info';
      req.log[level]('Request completed', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Number(process.hrtime.bigint() - startedAt) / 1e6,
      });
    });

    next();
  };
}
