const LOG_LEVELS = ['debug', 'info', 'warn', 'error', 'silent'];
const DEV_EVENTS_API_URL = 'http://localhost:8082';

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

/**
 * Reads and validates configuration from environment variables.
 * Fails fast with a ConfigError so a misconfigured pod never starts serving.
 */
export function loadConfig(env = process.env) {
  const isProduction = env.NODE_ENV === 'production';

  return Object.freeze({
    port: readInteger(env, 'PORT', { fallback: 8080, min: 1, max: 65535 }),
    logLevel: readEnum(env, 'LOG_LEVEL', LOG_LEVELS, 'info'),
    eventsApiUrl: readHttpUrl(env, 'EVENTS_API_URL', isProduction ? undefined : DEV_EVENTS_API_URL),
    eventsApiTimeoutMs: readInteger(env, 'EVENTS_API_TIMEOUT_MS', { fallback: 5000, min: 100, max: 60_000 }),
    // Number of reverse-proxy hops in front of the app whose X-Forwarded-For
    // header can be trusted. 0 = use the socket address (no proxy / L4 LB).
    trustProxyHops: readInteger(env, 'TRUST_PROXY_HOPS', { fallback: 0, min: 0, max: 10 }),
    rateLimit: Object.freeze({
      windowMs: readInteger(env, 'RATE_LIMIT_WINDOW_MS', { fallback: 15 * 60_000, min: 1000, max: 24 * 3_600_000 }),
      maxRequests: readInteger(env, 'RATE_LIMIT_MAX_REQUESTS', { fallback: 300, min: 1, max: 100_000 }),
      maxWrites: readInteger(env, 'RATE_LIMIT_MAX_WRITES', { fallback: 20, min: 1, max: 100_000 }),
    }),
    shutdownTimeoutMs: readInteger(env, 'SHUTDOWN_TIMEOUT_MS', { fallback: 10_000, min: 0, max: 120_000 }),
  });
}

function readInteger(env, name, { fallback, min, max }) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ConfigError(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function readEnum(env, name, allowed, fallback) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  if (!allowed.includes(raw)) {
    throw new ConfigError(`${name} must be one of: ${allowed.join(', ')}`);
  }
  return raw;
}

function readHttpUrl(env, name, fallback) {
  const raw = env[name] || fallback;
  if (!raw) throw new ConfigError(`${name} is required`);

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new ConfigError(`${name} must be a valid URL`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ConfigError(`${name} must use http or https`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new ConfigError(`${name} must not contain credentials, a query string or a fragment`);
  }
  return url.href.replace(/\/+$/, '');
}
