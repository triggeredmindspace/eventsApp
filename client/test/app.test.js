import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { EventsApiError } from '../src/services/eventsApiClient.js';
import { createStubEventsApi, startApp, submitForm } from './helpers.js';

describe('web app', () => {
  let ctx;
  afterEach(() => ctx?.close());

  describe('GET /', () => {
    it('renders the events from the API', async () => {
      const eventsApi = createStubEventsApi({ events: [{ id: '1', title: 'Hackathon', description: 'Build things' }] });
      ctx = await startApp({ eventsApi });

      const res = await fetch(`${ctx.baseUrl}/`);
      const html = await res.text();
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type'), /text\/html/);
      assert.ok(html.includes('<h1>Welcome to Event Hub</h1>'));
      assert.ok(html.includes('Hackathon'));
      assert.ok(html.includes('Build things'));
    });

    it('forwards its request ID to the API for log correlation', async () => {
      const eventsApi = createStubEventsApi();
      ctx = await startApp({ eventsApi });

      const res = await fetch(`${ctx.baseUrl}/`, { headers: { 'x-request-id': 'trace-1' } });
      await res.text();
      assert.deepEqual(eventsApi.calls.list, [{ requestId: 'trace-1' }]);
    });

    it('HTML-escapes event content (no stored XSS)', async () => {
      const payload = '<script>alert(1)</script><img src=x onerror=alert(2)>';
      ctx = await startApp({
        eventsApi: createStubEventsApi({ events: [{ id: '1', title: payload, description: payload }] }),
      });

      const html = await (await fetch(`${ctx.baseUrl}/`)).text();
      assert.ok(!html.includes('<script>alert(1)</script>'));
      assert.ok(!html.includes('<img src=x'));
      assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    });

    it('shows a friendly 502 page without leaking upstream details when the API fails', async () => {
      const listError = new EventsApiError('GET /events failed', {
        cause: new Error('connect ECONNREFUSED 10.0.0.12:8082'),
      });
      ctx = await startApp({ eventsApi: createStubEventsApi({ listError }) });

      const res = await fetch(`${ctx.baseUrl}/`);
      const html = await res.text();
      assert.equal(res.status, 502);
      assert.ok(html.includes('Events are temporarily unavailable'));
      assert.ok(!html.includes('ECONNREFUSED'));
      assert.ok(!html.includes('10.0.0.12'));
      assert.ok(html.includes(res.headers.get('x-request-id')));
    });
  });

  describe('POST /events', () => {
    it('creates the event and redirects back to the list (Post/Redirect/Get)', async () => {
      const eventsApi = createStubEventsApi();
      ctx = await startApp({ eventsApi });

      const res = await submitForm(`${ctx.baseUrl}/events`, { title: 'Party', description: 'Fun', role: 'admin' });
      assert.equal(res.status, 303);
      assert.equal(res.headers.get('location'), '/');
      assert.deepEqual(eventsApi.calls.create[0].input, { title: 'Party', description: 'Fun' });
    });

    it('re-renders the form with field errors and escaped values when the API rejects input', async () => {
      const createError = new EventsApiError('POST /events responded with 400', {
        status: 400,
        details: [{ field: 'title', message: 'Title is required' }],
      });
      ctx = await startApp({ eventsApi: createStubEventsApi({ createError }) });

      const res = await submitForm(`${ctx.baseUrl}/events`, { title: '', description: '"><script>x</script>' });
      const html = await res.text();
      assert.equal(res.status, 400);
      assert.ok(html.includes('Title is required'));
      assert.ok(html.includes('aria-invalid="true"'));
      assert.ok(html.includes('&quot;&gt;&lt;script&gt;x&lt;/script&gt;'));
      assert.ok(!html.includes('<script>x</script>'));
    });

    it('treats repeated or missing fields as empty strings', async () => {
      const eventsApi = createStubEventsApi();
      ctx = await startApp({ eventsApi });

      await submitForm(`${ctx.baseUrl}/events`, [
        ['title', 'a'],
        ['title', 'b'],
      ]);
      assert.deepEqual(eventsApi.calls.create[0].input, { title: '', description: '' });
    });

    it('rejects cross-site form submissions', async () => {
      const eventsApi = createStubEventsApi();
      ctx = await startApp({ eventsApi });

      const res = await submitForm(
        `${ctx.baseUrl}/events`,
        { title: 'x', description: 'y' },
        { 'sec-fetch-site': 'cross-site' },
      );
      assert.equal(res.status, 403);
      assert.equal(eventsApi.calls.create.length, 0);
    });

    it('allows same-origin form submissions', async () => {
      ctx = await startApp();
      const res = await submitForm(
        `${ctx.baseUrl}/events`,
        { title: 'x', description: 'y' },
        { 'sec-fetch-site': 'same-origin' },
      );
      assert.equal(res.status, 303);
    });

    it('rate-limits writes', async () => {
      ctx = await startApp({ env: { RATE_LIMIT_MAX_WRITES: '2' } });
      const statuses = [];
      for (let i = 0; i < 3; i += 1) {
        const res = await submitForm(`${ctx.baseUrl}/events`, { title: 'x', description: 'y' });
        statuses.push(res.status);
      }
      assert.deepEqual(statuses, [303, 303, 429]);
    });

    it('rejects oversized form bodies with 413', async () => {
      ctx = await startApp();
      const res = await submitForm(`${ctx.baseUrl}/events`, { title: 'x', description: 'y'.repeat(20_000) });
      assert.equal(res.status, 413);
    });
  });

  describe('cross-cutting behaviour', () => {
    it('sets a strict Content-Security-Policy and other security headers', async () => {
      ctx = await startApp();
      const res = await fetch(`${ctx.baseUrl}/`);
      const csp = res.headers.get('content-security-policy');
      assert.match(csp, /default-src 'self'/);
      assert.match(csp, /frame-ancestors 'none'/);
      assert.match(csp, /style-src 'self'(;|$)/);
      assert.doesNotMatch(csp, /upgrade-insecure-requests/);
      assert.equal(res.headers.get('x-powered-by'), null);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    });

    it('serves the stylesheet', async () => {
      ctx = await startApp();
      const res = await fetch(`${ctx.baseUrl}/css/main.css`);
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type'), /text\/css/);
    });

    it('renders an HTML 404 page', async () => {
      ctx = await startApp();
      const res = await fetch(`${ctx.baseUrl}/does-not-exist`);
      assert.equal(res.status, 404);
      assert.ok((await res.text()).includes('that page does not exist'));
    });

    it('exposes health and readiness endpoints', async () => {
      ctx = await startApp();
      assert.equal((await fetch(`${ctx.baseUrl}/healthz`)).status, 200);
      assert.equal((await fetch(`${ctx.baseUrl}/readyz`)).status, 200);
      assert.deepEqual(await (await fetch(`${ctx.baseUrl}/version`)).json(), { version: '9.9.9' });
    });
  });
});
