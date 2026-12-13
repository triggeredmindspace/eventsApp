import { HttpError } from '../errors.js';

const ALLOWED_FETCH_SITES = new Set(['same-origin', 'none']);

/**
 * Blocks state-changing requests that a browser reports as coming from
 * another site (Fetch Metadata, sent by all current browsers). This stops
 * other websites from submitting forms to this app on a visitor's behalf.
 *
 * Requests without the header (curl, very old browsers) are allowed; the
 * backend validates every write and the write rate limit still applies.
 */
export function rejectCrossSiteRequests(req, _res, next) {
  const site = req.get('sec-fetch-site');
  if (site && !ALLOWED_FETCH_SITES.has(site)) {
    next(new HttpError(403, 'Cross-site form submissions are not allowed.'));
    return;
  }
  next();
}
