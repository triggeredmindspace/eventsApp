import { Router } from 'express';
import { rejectCrossSiteRequests } from '../middleware/rejectCrossSiteRequests.js';
import { EventsApiError } from '../services/eventsApiClient.js';

// Mirrors the backend limits so browsers can give instant feedback.
// The backend remains the source of truth for validation.
const FIELD_LIMITS = { titleMaxLength: 100, descriptionMaxLength: 1000 };

export function pagesRouter({ eventsApi, writeLimiter }) {
  const router = Router();

  router.get('/', async (req, res) => {
    const events = await eventsApi.listEvents({ requestId: req.id });
    res.render('home', { pageTitle: 'Events', events, form: { values: {}, errors: {} }, limits: FIELD_LIMITS });
  });

  router.post('/events', writeLimiter, rejectCrossSiteRequests, async (req, res) => {
    const values = {
      title: asString(req.body?.title),
      description: asString(req.body?.description),
    };

    try {
      await eventsApi.createEvent(values, { requestId: req.id });
    } catch (err) {
      if (!(err instanceof EventsApiError && err.status === 400)) throw err;

      const events = await eventsApi.listEvents({ requestId: req.id });
      res.status(400).render('home', {
        pageTitle: 'Events',
        events,
        form: { values, errors: toFieldErrors(err.details) },
        limits: FIELD_LIMITS,
      });
      return;
    }

    // Post/Redirect/Get: refreshing the page will not resubmit the form.
    res.redirect(303, '/');
  });

  return router;
}

function asString(value) {
  return typeof value === 'string' ? value : '';
}

function toFieldErrors(details = []) {
  const errors = {};
  for (const { field, message } of details) {
    if ((field === 'title' || field === 'description') && typeof message === 'string') {
      errors[field] = message;
    }
  }
  if (Object.keys(errors).length === 0) {
    errors.form = 'Please check your input and try again.';
  }
  return errors;
}
