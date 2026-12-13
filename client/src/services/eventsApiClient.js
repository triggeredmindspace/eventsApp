/**
 * Raised when the events API cannot be reached or returns an error.
 * `status` is the upstream HTTP status (undefined for network errors and
 * timeouts); `details` carries field-level validation errors on a 400.
 */
export class EventsApiError extends Error {
  constructor(message, { status, details, cause } = {}) {
    super(message, { cause });
    this.name = 'EventsApiError';
    this.status = status;
    this.details = details;
  }
}

/**
 * Thin client for the backend events API, built on Node's native fetch.
 *
 * Every call has a timeout, never follows redirects, and only talks to the
 * configured base URL with fixed paths, so user input can never influence
 * which host is contacted.
 */
export function createEventsApiClient({ baseUrl, timeoutMs, fetchImpl = globalThis.fetch }) {
  async function request(path, { method = 'GET', body, requestId } = {}) {
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (requestId) headers['x-request-id'] = requestId;

    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (cause) {
      const reason = cause?.name === 'TimeoutError' ? 'timed out' : 'failed';
      throw new EventsApiError(`${method} ${path} ${reason}`, { cause });
    }

    const payload = await readJson(response);
    if (!response.ok) {
      throw new EventsApiError(`${method} ${path} responded with ${response.status}`, {
        status: response.status,
        details: Array.isArray(payload?.error?.details) ? payload.error.details : undefined,
      });
    }
    return payload;
  }

  return {
    async listEvents({ requestId } = {}) {
      const payload = await request('/events', { requestId });
      if (!Array.isArray(payload?.events)) {
        throw new EventsApiError('GET /events returned an unexpected response');
      }
      return payload.events;
    },

    async createEvent({ title, description }, { requestId } = {}) {
      const payload = await request('/events', { method: 'POST', body: { title, description }, requestId });
      return payload?.event;
    },
  };
}

async function readJson(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
