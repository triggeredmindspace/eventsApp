import { STATUS_CODES } from 'node:http';
import { HttpError } from '../errors.js';
import { EventsApiError } from '../services/eventsApiClient.js';

export function notFound(_req, _res, next) {
  next(new HttpError(404, 'Sorry, that page does not exist.'));
}

/**
 * Renders a friendly error page without leaking internals (upstream hosts,
 * stack traces, library messages). Full details go to the log only, tagged
 * with the request ID that is also shown to the user for support.
 */
// Express identifies error handlers by their four-argument signature.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const { status, message } = describe(err);

  if (status >= 500) {
    req.log?.error('Request failed', { err });
  } else {
    req.log?.warn('Request rejected', { status, reason: err?.message });
  }

  if (res.headersSent) {
    res.destroy();
    return;
  }

  res.status(status).render('error', {
    pageTitle: STATUS_CODES[status],
    status,
    message,
    requestId: req.id,
  });
}

function describe(err) {
  if (err instanceof HttpError) {
    return { status: err.status, message: err.message };
  }
  if (err instanceof EventsApiError) {
    return { status: 502, message: 'Events are temporarily unavailable. Please try again shortly.' };
  }
  if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) {
    // e.g. body parser errors such as 413 Payload Too Large.
    return { status: err.status, message: STATUS_CODES[err.status] };
  }
  return { status: 500, message: 'Something went wrong. Please try again.' };
}
