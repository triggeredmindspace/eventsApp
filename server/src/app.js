import express from 'express';
import helmet from 'helmet';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { requestContext } from './middleware/requestContext.js';
import { eventsRouter } from './routes/events.js';
import { HEALTH_PATHS, healthRouter } from './routes/health.js';

/**
 * Builds the Express app without starting a server, so it can be tested
 * in-process and its dependencies (store, logger) can be swapped.
 */
export function createApp({ repository, logger, version, isReady = () => true }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(requestContext(logger, { quietPaths: HEALTH_PATHS }));
  app.use(express.json({ limit: '10kb', strict: true }));

  app.use(healthRouter({ version, isReady }));
  app.use('/events', eventsRouter({ repository }));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
