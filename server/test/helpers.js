import { once } from 'node:events';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { InMemoryEventRepository } from '../src/events/inMemoryEventRepository.js';
import { createLogger } from '../src/logger.js';

export const silentLogger = createLogger({ level: 'silent' });

/** Starts the app on an ephemeral port and returns its base URL. */
export async function startApp({ repository = new InMemoryEventRepository(), isReady } = {}) {
  const app = createApp({ repository, logger: silentLogger, version: '9.9.9', isReady });
  const server = http.createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    repository,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export function postJson(url, body, headers = {}) {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}
