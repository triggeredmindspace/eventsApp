import { readFileSync } from 'node:fs';
import { createApp } from './app.js';
import { ConfigError, loadConfig } from './config.js';
import { startHttpServer } from './httpServer.js';
import { createLogger } from './logger.js';
import { createEventsApiClient } from './services/eventsApiClient.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

let config;
try {
  config = loadConfig();
} catch (err) {
  if (!(err instanceof ConfigError)) throw err;
  createLogger({ base: { service: 'events-web' } }).error('Invalid configuration', { err });
  process.exit(1);
}

const logger = createLogger({ level: config.logLevel, base: { service: 'events-web', version } });
const eventsApi = createEventsApiClient({ baseUrl: config.eventsApiUrl, timeoutMs: config.eventsApiTimeoutMs });

let ready = true;
const app = createApp({ config, eventsApi, logger, version, isReady: () => ready });

startHttpServer(app, {
  port: config.port,
  logger,
  shutdownTimeoutMs: config.shutdownTimeoutMs,
  onShutdownStart: () => {
    ready = false;
  },
});

logger.info('Using events API', { eventsApiUrl: config.eventsApiUrl });
