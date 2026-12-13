const LOG_LEVELS = ['debug', 'info', 'warn', 'error', 'silent'];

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
  return Object.freeze({
    port: readInteger(env, 'PORT', { fallback: 8082, min: 1, max: 65535 }),
    logLevel: readEnum(env, 'LOG_LEVEL', LOG_LEVELS, 'info'),
    maxEvents: readInteger(env, 'MAX_EVENTS', { fallback: 500, min: 1, max: 100_000 }),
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
