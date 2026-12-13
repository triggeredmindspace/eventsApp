import { randomUUID } from 'node:crypto';

export class EventStoreFullError extends Error {
  constructor(maxEvents) {
    super(`Event store is full (limit: ${maxEvents})`);
    this.name = 'EventStoreFullError';
  }
}

export const DEMO_EVENTS = Object.freeze([
  { title: 'an event', description: 'something really cool' },
  { title: 'another event', description: 'something even cooler' },
]);

/**
 * In-memory event store, for demos and tests only.
 *
 * Every replica has its own copy, and data is lost on restart. Run a single
 * replica, or implement this interface (list / findById / create) on top of
 * a database before scaling out.
 *
 * Records are frozen so callers cannot mutate stored state, and the store is
 * capped so untrusted writes cannot exhaust memory.
 */
export class InMemoryEventRepository {
  #events = new Map();
  #maxEvents;
  #now;

  constructor({ maxEvents = 500, seed = [], now = () => new Date() } = {}) {
    this.#maxEvents = maxEvents;
    this.#now = now;
    for (const event of seed) this.create(event);
  }

  list() {
    return [...this.#events.values()];
  }

  findById(id) {
    return this.#events.get(id) ?? null;
  }

  create({ title, description }) {
    if (this.#events.size >= this.#maxEvents) {
      throw new EventStoreFullError(this.#maxEvents);
    }
    const event = Object.freeze({
      id: randomUUID(),
      title,
      description,
      createdAt: this.#now().toISOString(),
    });
    this.#events.set(event.id, event);
    return event;
  }
}
