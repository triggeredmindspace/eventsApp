import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { InMemoryEventRepository } from '../src/events/inMemoryEventRepository.js';
import { postJson, startApp } from './helpers.js';

describe('events API', () => {
  let ctx;
  before(async () => {
    ctx = await startApp({
      repository: new InMemoryEventRepository({ seed: [{ title: 'seeded', description: 'seed event' }] }),
    });
  });
  after(() => ctx.close());

  describe('health endpoints', () => {
    for (const path of ['/', '/healthz', '/readyz']) {
      it(`GET ${path} returns 200`, async () => {
        const res = await fetch(`${ctx.baseUrl}${path}`);
        assert.equal(res.status, 200);
        assert.match(res.headers.get('content-type'), /application\/json/);
      });
    }

    it('GET /version returns the app version', async () => {
      const res = await fetch(`${ctx.baseUrl}/version`);
      assert.deepEqual(await res.json(), { version: '9.9.9' });
    });

    it('GET /readyz returns 503 once shutdown has started', async () => {
      const shuttingDown = await startApp({ isReady: () => false });
      try {
        const res = await fetch(`${shuttingDown.baseUrl}/readyz`);
        assert.equal(res.status, 503);
      } finally {
        await shuttingDown.close();
      }
    });
  });

  describe('GET /events', () => {
    it('returns the list of events', async () => {
      const res = await fetch(`${ctx.baseUrl}/events`);
      assert.equal(res.status, 200);
      const { events } = await res.json();
      assert.ok(Array.isArray(events));
      assert.equal(events[0].title, 'seeded');
    });

    it('GET /events/:id returns a single event', async () => {
      const [seeded] = ctx.repository.list();
      const res = await fetch(`${ctx.baseUrl}/events/${seeded.id}`);
      assert.equal(res.status, 200);
      assert.deepEqual((await res.json()).event, seeded);
    });

    it('GET /events/:id returns 404 for an unknown id', async () => {
      const res = await fetch(`${ctx.baseUrl}/events/does-not-exist`);
      assert.equal(res.status, 404);
      assert.equal((await res.json()).error.message, 'Event not found');
    });
  });

  describe('POST /events', () => {
    it('creates an event and returns 201 with its location', async () => {
      const res = await postJson(`${ctx.baseUrl}/events`, { title: '  New  ', description: 'Desc' });
      assert.equal(res.status, 201);
      const { event } = await res.json();
      assert.equal(event.title, 'New');
      assert.equal(event.description, 'Desc');
      assert.match(event.id, /^[0-9a-f-]{36}$/);
      assert.equal(res.headers.get('location'), `/events/${event.id}`);
    });

    it('ignores unknown fields such as a client-supplied id', async () => {
      const res = await postJson(`${ctx.baseUrl}/events`, {
        title: 't',
        description: 'd',
        id: 'attacker-chosen',
        isAdmin: true,
      });
      const { event } = await res.json();
      assert.notEqual(event.id, 'attacker-chosen');
      assert.equal(Object.hasOwn(event, 'isAdmin'), false);
    });

    it('rejects invalid input with field-level details', async () => {
      const res = await postJson(`${ctx.baseUrl}/events`, { title: '', description: { $ne: 1 } });
      assert.equal(res.status, 400);
      const { error } = await res.json();
      assert.equal(error.message, 'Invalid event');
      assert.deepEqual(error.details.map((d) => d.field), ['title', 'description']);
      assert.ok(error.requestId);
    });

    it('rejects non-JSON content types with 415', async () => {
      const res = await fetch(`${ctx.baseUrl}/events`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'title=a&description=b',
      });
      assert.equal(res.status, 415);
    });

    it('rejects malformed JSON without echoing parser internals', async () => {
      const res = await postJson(`${ctx.baseUrl}/events`, '{"title": ');
      assert.equal(res.status, 400);
      const { error } = await res.json();
      assert.equal(error.message, 'Bad Request');
    });

    it('rejects oversized payloads with 413', async () => {
      const res = await postJson(`${ctx.baseUrl}/events`, { title: 'x', description: 'y'.repeat(20_000) });
      assert.equal(res.status, 413);
    });

    it('returns 503 when the store is full', async () => {
      const full = await startApp({ repository: new InMemoryEventRepository({ maxEvents: 0 }) });
      try {
        const res = await postJson(`${full.baseUrl}/events`, { title: 't', description: 'd' });
        assert.equal(res.status, 503);
        assert.equal((await res.json()).error.message, 'Service Unavailable');
      } finally {
        await full.close();
      }
    });
  });

  describe('cross-cutting behaviour', () => {
    it('returns JSON 404 for unknown routes', async () => {
      const res = await fetch(`${ctx.baseUrl}/nope`);
      assert.equal(res.status, 404);
      assert.equal((await res.json()).error.message, 'Resource not found');
    });

    it('sets security headers and hides the framework', async () => {
      const res = await fetch(`${ctx.baseUrl}/healthz`);
      assert.equal(res.headers.get('x-powered-by'), null);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.ok(res.headers.get('content-security-policy'));
    });

    it('propagates a well-formed X-Request-Id and replaces a malformed one', async () => {
      const good = await fetch(`${ctx.baseUrl}/healthz`, { headers: { 'x-request-id': 'abc-123' } });
      assert.equal(good.headers.get('x-request-id'), 'abc-123');

      const bad = await fetch(`${ctx.baseUrl}/healthz`, { headers: { 'x-request-id': 'bad id; injected' } });
      assert.notEqual(bad.headers.get('x-request-id'), 'bad id; injected');
      assert.match(bad.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
    });
  });
});
