import { Router } from 'express';
import { HttpError } from '../errors.js';
import { validateNewEvent } from '../events/eventValidation.js';
import { EventStoreFullError } from '../events/inMemoryEventRepository.js';

export function eventsRouter({ repository }) {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json({ events: repository.list() });
  });

  router.get('/:id', (req, res) => {
    const event = repository.findById(req.params.id);
    if (!event) throw new HttpError(404, 'Event not found');
    res.json({ event });
  });

  router.post('/', (req, res) => {
    if (!req.is('application/json')) {
      throw new HttpError(415, 'Content-Type must be application/json');
    }

    const result = validateNewEvent(req.body);
    if (!result.ok) {
      throw new HttpError(400, 'Invalid event', { details: result.errors });
    }

    let event;
    try {
      event = repository.create(result.value);
    } catch (err) {
      if (err instanceof EventStoreFullError) {
        throw new HttpError(503, 'Unable to store more events', { cause: err });
      }
      throw err;
    }

    req.log.info('Event created', { eventId: event.id });
    res.status(201).location(`${req.baseUrl}/${event.id}`).json({ event });
  });

  return router;
}
