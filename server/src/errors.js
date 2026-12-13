/**
 * An error whose message is safe to return to API callers.
 * Anything that is not an HttpError is treated as an internal error and its
 * message is never sent to the client.
 */
export class HttpError extends Error {
  constructor(status, message, { details, cause } = {}) {
    super(message, { cause });
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
  }
}
