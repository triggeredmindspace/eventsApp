import { once } from 'node:events';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/logger.js';

export const silentLogger = createLogger({ level: 'silent' });

/** A programmable stand-in for the events API client. */
export function createStubEventsApi({ events = [], listError, createError } = {}) {
  const calls = { list: [], create: [] };
  return {
    calls,
    async listEvents(options) {
      calls.list.push(options);
      if (listError) throw listError;
      return events;
    },
    async createEvent(input, options) {
      calls.create.push({ input, options });
      if (createError) throw createError;
      return { id: 'new', ...input };
    },
  };
}

/** Starts the app on an ephemeral port and returns its base URL. */
export async function startApp({ eventsApi = createStubEventsApi(), env = {} } = {}) {
  const config = loadConfig({ EVENTS_API_URL: 'http://api.invalid', ...env });
  const app = createApp({ config, eventsApi, logger: silentLogger, version: '9.9.9' });
  return listen(app);
}

export async function listen(handler) {
  const server = http.createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

export function submitForm(url, fields, headers = {}) {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
    body: new URLSearchParams(fields).toString(),
    redirect: 'manual',
  });
}
