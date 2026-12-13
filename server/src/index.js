import { readFileSync } from 'node:fs';
import { createApp } from './app.js';
import { ConfigError, loadConfig } from './config.js';
import { DEMO_EVENTS, InMemoryEventRepository } from './events/inMemoryEventRepository.js';
import { startHttpServer } from './httpServer.js';
import { createLogger } from './logger.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

let config;
try {
  config = loadConfig();
} catch (err) {
  if (!(err instanceof ConfigError)) throw err;
  createLogger({ base: { service: 'events-api' } }).error('Invalid configuration', { err });
  process.exit(1);
}

const logger = createLogger({ level: config.logLevel, base: { service: 'events-api', version } });
const repository = new InMemoryEventRepository({ maxEvents: config.maxEvents, seed: DEMO_EVENTS });

let ready = true;
const app = createApp({ repository, logger, version, isReady: () => ready });

startHttpServer(app, {
  port: config.port,
  logger,
  shutdownTimeoutMs: config.shutdownTimeoutMs,
  onShutdownStart: () => {
    ready = false;
  },
});
