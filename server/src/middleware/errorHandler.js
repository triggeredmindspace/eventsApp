import { STATUS_CODES } from 'node:http';
import { HttpError } from '../errors.js';

export function notFound(req, _res, next) {
  next(new HttpError(404, 'Resource not found'));
}

/**
 * Converts errors into a consistent JSON shape without leaking internals.
 *
 * - HttpError: its message (and validation details) are returned as-is.
 * - Other 4xx errors (e.g. malformed JSON, payload too large from the body
 *   parser): only the generic HTTP status text is returned.
 * - Everything else: a generic 500. The real error is logged, never sent.
 */
// Express identifies error handlers by their four-argument signature.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const status = isClientOrServerError(err?.status) ? err.status : 500;
  const log = req.log;

  if (status >= 500) {
    log?.error('Request failed', { err });
  } else {
    log?.warn('Request rejected', { status, reason: err?.message });
  }

  if (res.headersSent) {
    // Too late to send a clean response; let Node terminate the connection.
    res.destroy();
    return;
  }

  const message = err instanceof HttpError && status < 500 ? err.message : STATUS_CODES[status];
  const body = { error: { message, requestId: req.id } };
  if (err instanceof HttpError && err.details) body.error.details = err.details;

  res.status(status).json(body);
}

function isClientOrServerError(status) {
  return Number.isInteger(status) && status >= 400 && status <= 599;
}
