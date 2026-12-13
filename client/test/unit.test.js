import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { ConfigError, loadConfig } from '../src/config.js';
import { EventsApiError, createEventsApiClient } from '../src/services/eventsApiClient.js';
import { listen } from './helpers.js';

describe('eventsApiClient', () => {
  let upstream;
  afterEach(() => upstream?.close());

  /** Starts a fake backend; `handler(req, body, res)` decides the response. */
  async function fakeApi(handler) {
    const seen = [];
    upstream = await listen((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        seen.push({ method: req.method, url: req.url, headers: req.headers, body });
        handler(req, body, res);
      });
    });
    return { seen, client: createEventsApiClient({ baseUrl: upstream.baseUrl, timeoutMs: 200 }) };
  }

  function json(res, status, payload) {
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(payload));
  }

  it('lists events and forwards the request ID', async () => {
    const { client, seen } = await fakeApi((_req, _body, res) => json(res, 200, { events: [{ id: '1' }] }));
    assert.deepEqual(await client.listEvents({ requestId: 'r-1' }), [{ id: '1' }]);
    assert.equal(seen[0].url, '/events');
    assert.equal(seen[0].headers['x-request-id'], 'r-1');
  });

  it('creates events by POSTing JSON with only the known fields', async () => {
    const { client, seen } = await fakeApi((_req, _body, res) => json(res, 201, { event: { id: '1' } }));
    await client.createEvent({ title: 't', description: 'd', extra: 'dropped' });
    assert.equal(seen[0].method, 'POST');
    assert.equal(seen[0].headers['content-type'], 'application/json');
    assert.deepEqual(JSON.parse(seen[0].body), { title: 't', description: 'd' });
  });

  it('surfaces validation details from a 400 response', async () => {
    const details = [{ field: 'title', message: 'Title is required' }];
    const { client } = await fakeApi((_req, _body, res) => json(res, 400, { error: { message: 'Invalid', details } }));
    await assert.rejects(client.createEvent({ title: '', description: '' }), (err) => {
      assert.ok(err instanceof EventsApiError);
      assert.equal(err.status, 400);
      assert.deepEqual(err.details, details);
      return true;
    });
  });

  it('fails on server errors and non-JSON responses', async () => {
    const { client } = await fakeApi((_req, _body, res) => res.writeHead(500).end('<html>oops</html>'));
    await assert.rejects(client.listEvents(), (err) => err instanceof EventsApiError && err.status === 500);
  });

  it('fails when the response has an unexpected shape', async () => {
    const { client } = await fakeApi((_req, _body, res) => json(res, 200, { events: 'nope' }));
    await assert.rejects(client.listEvents(), EventsApiError);
  });

  it('times out slow responses', async () => {
    const { client } = await fakeApi(() => {
      /* never respond */
    });
    await assert.rejects(client.listEvents(), /timed out/);
  });

  it('refuses to follow redirects', async () => {
    const { client } = await fakeApi((_req, _body, res) =>
      res.writeHead(302, { location: 'http://169.254.169.254/' }).end(),
    );
    await assert.rejects(client.listEvents(), EventsApiError);
  });

  it('reports network errors as EventsApiError', async () => {
    const client = createEventsApiClient({ baseUrl: 'http://127.0.0.1:1', timeoutMs: 500 });
    await assert.rejects(client.listEvents(), (err) => err instanceof EventsApiError && err.status === undefined);
  });
});

describe('loadConfig', () => {
  it('defaults the API URL to localhost outside production', () => {
    const config = loadConfig({});
    assert.equal(config.eventsApiUrl, 'http://localhost:8082');
    assert.equal(config.port, 8080);
    assert.equal(config.trustProxyHops, 0);
  });

  it('requires EVENTS_API_URL in production', () => {
    assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /EVENTS_API_URL is required/);
  });

  it('normalises a trailing slash', () => {
    assert.equal(loadConfig({ EVENTS_API_URL: 'http://server-lb:8082/' }).eventsApiUrl, 'http://server-lb:8082');
  });

  for (const url of ['not a url', 'ftp://host', 'file:///etc/passwd', 'http://user:pw@host', 'http://host/?q=1']) {
    it(`rejects EVENTS_API_URL=${url}`, () => {
      assert.throws(() => loadConfig({ EVENTS_API_URL: url }), ConfigError);
    });
  }

  it('rejects invalid numbers', () => {
    assert.throws(() => loadConfig({ RATE_LIMIT_MAX_WRITES: '-1' }), ConfigError);
    assert.throws(() => loadConfig({ TRUST_PROXY_HOPS: 'true' }), ConfigError);
  });
});
