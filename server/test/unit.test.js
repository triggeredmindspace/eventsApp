import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { describe, it } from 'node:test';
import { ConfigError, loadConfig } from '../src/config.js';
import { validateNewEvent } from '../src/events/eventValidation.js';
import { EventStoreFullError, InMemoryEventRepository } from '../src/events/inMemoryEventRepository.js';
import { createLogger } from '../src/logger.js';

describe('validateNewEvent', () => {
  it('accepts and normalises valid input', () => {
    const result = validateNewEvent({ title: '  Party ', description: 'Line one\nLine two' });
    assert.deepEqual(result, { ok: true, value: { title: 'Party', description: 'Line one\nLine two' } });
  });

  for (const body of [null, [], 'string', 42]) {
    it(`rejects a non-object body (${JSON.stringify(body)})`, () => {
      assert.equal(validateNewEvent(body).ok, false);
    });
  }

  it('rejects missing, blank and non-string fields', () => {
    const result = validateNewEvent({ title: '   ', description: ['array'] });
    assert.deepEqual(result.errors, [
      { field: 'title', message: 'Title is required' },
      { field: 'description', message: 'Description is required' },
    ]);
  });

  it('enforces maximum lengths', () => {
    const result = validateNewEvent({ title: 'x'.repeat(101), description: 'ok' });
    assert.deepEqual(result.errors, [{ field: 'title', message: 'Title must be at most 100 characters' }]);
  });

  it('rejects control characters (and line breaks in the title)', () => {
    assert.equal(validateNewEvent({ title: 'a\nb', description: 'ok' }).ok, false);
    assert.equal(validateNewEvent({ title: 'ok', description: 'bell\u0007' }).ok, false);
  });

  it('does not read inherited properties', () => {
    const input = Object.create({ title: 'inherited', description: 'inherited' });
    assert.equal(validateNewEvent(input).ok, false);
  });
});

describe('InMemoryEventRepository', () => {
  it('creates frozen events with generated ids', () => {
    const repo = new InMemoryEventRepository({ now: () => new Date('2026-01-01T00:00:00Z') });
    const event = repo.create({ title: 't', description: 'd' });
    assert.ok(Object.isFrozen(event));
    assert.equal(event.createdAt, '2026-01-01T00:00:00.000Z');
    assert.equal(repo.findById(event.id), event);
    assert.equal(repo.findById('missing'), null);
  });

  it('list() returns a copy that cannot change the store', () => {
    const repo = new InMemoryEventRepository({ seed: [{ title: 't', description: 'd' }] });
    repo.list().push({ id: 'injected' });
    assert.equal(repo.list().length, 1);
  });

  it('refuses writes beyond maxEvents', () => {
    const repo = new InMemoryEventRepository({ maxEvents: 1 });
    repo.create({ title: 't', description: 'd' });
    assert.throws(() => repo.create({ title: 't', description: 'd' }), EventStoreFullError);
  });
});

describe('loadConfig', () => {
  it('provides defaults', () => {
    assert.deepEqual(loadConfig({}), { port: 8082, logLevel: 'info', maxEvents: 500, shutdownTimeoutMs: 10_000 });
  });

  it('parses valid overrides', () => {
    const config = loadConfig({ PORT: '9000', LOG_LEVEL: 'debug', MAX_EVENTS: '10' });
    assert.equal(config.port, 9000);
    assert.equal(config.logLevel, 'debug');
    assert.equal(config.maxEvents, 10);
  });

  for (const env of [{ PORT: 'abc' }, { PORT: '70000' }, { LOG_LEVEL: 'verbose' }, { MAX_EVENTS: '0' }]) {
    it(`rejects ${JSON.stringify(env)}`, () => {
      assert.throws(() => loadConfig(env), ConfigError);
    });
  }
});

describe('createLogger', () => {
  function capture(level) {
    const lines = [];
    const stream = new Writable({
      write(chunk, _enc, cb) {
        lines.push(JSON.parse(chunk));
        cb();
      },
    });
    return { logger: createLogger({ level, stream }), lines };
  }

  it('writes one JSON object per line and respects the level', () => {
    const { logger, lines } = capture('info');
    logger.debug('hidden');
    logger.child({ requestId: 'r1' }).info('shown', { a: 1 });
    assert.equal(lines.length, 1);
    assert.equal(lines[0].msg, 'shown');
    assert.equal(lines[0].requestId, 'r1');
    assert.equal(lines[0].a, 1);
  });

  it('serialises errors and keeps reserved keys intact', () => {
    const { logger, lines } = capture('info');
    logger.error('boom', { err: new Error('bad'), level: 'spoofed', msg: 'spoofed' });
    assert.equal(lines[0].err.message, 'bad');
    assert.equal(lines[0].level, 'error');
    assert.equal(lines[0].msg, 'boom');
  });
});
