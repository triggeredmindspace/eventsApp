const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: Infinity };

/**
 * Minimal structured (JSON lines) logger. Container platforms collect stdout,
 * and one JSON object per line keeps logs machine-parseable and safe from
 * log injection (newlines in values are escaped by JSON.stringify).
 */
export function createLogger({ level = 'info', stream = process.stdout, base = {} } = {}) {
  if (!(level in LEVELS)) throw new Error(`Unknown log level: ${level}`);
  const threshold = LEVELS[level];

  const write = (entryLevel, msg, fields) => {
    if (LEVELS[entryLevel] < threshold) return;
    const entry = { ...base, ...fields, time: new Date().toISOString(), level: entryLevel, msg };
    stream.write(`${JSON.stringify(entry, serializeErrors)}\n`);
  };

  return {
    debug: (msg, fields) => write('debug', msg, fields),
    info: (msg, fields) => write('info', msg, fields),
    warn: (msg, fields) => write('warn', msg, fields),
    error: (msg, fields) => write('error', msg, fields),
    child: (fields) => createLogger({ level, stream, base: { ...base, ...fields } }),
  };
}

function serializeErrors(_key, value) {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack, cause: value.cause };
  }
  return value;
}
