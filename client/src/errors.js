/**
 * An error whose message is safe to show to users.
 * Anything that is not an HttpError is treated as an internal error and its
 * message is never rendered.
 */
export class HttpError extends Error {
  constructor(status, message, { cause } = {}) {
    super(message, { cause });
    this.name = 'HttpError';
    this.status = status;
  }
}
