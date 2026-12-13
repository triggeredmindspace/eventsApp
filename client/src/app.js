import path from 'node:path';
import express from 'express';
import { engine } from 'express-handlebars';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { requestContext } from './middleware/requestContext.js';
import { HEALTH_PATHS, healthRouter } from './routes/health.js';
import { pagesRouter } from './routes/pages.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const VIEWS_DIR = path.join(ROOT_DIR, 'views');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

/**
 * Builds the Express app without starting a server, so it can be tested
 * in-process with a stubbed events API.
 */
export function createApp({ config, eventsApi, logger, version, isReady = () => true }) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxyHops);

  app.engine(
    'hbs',
    engine({
      extname: '.hbs',
      defaultLayout: 'main',
      layoutsDir: path.join(VIEWS_DIR, 'layouts'),
      partialsDir: path.join(VIEWS_DIR, 'partials'),
    }),
  );
  app.set('view engine', 'hbs');
  app.set('views', VIEWS_DIR);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // No inline styles or third-party origins are needed.
          'style-src': ["'self'"],
          'font-src': ["'self'"],
          'frame-ancestors': ["'none'"],
          // Leave off until the site is served over HTTPS, otherwise browsers
          // would rewrite the form submission to an https:// URL that fails.
          'upgrade-insecure-requests': null,
        },
      },
    }),
  );

  app.use(requestContext(logger, { quietPaths: HEALTH_PATHS }));
  app.use(healthRouter({ version, isReady }));

  app.use(
    rateLimit({
      windowMs: config.rateLimit.windowMs,
      limit: config.rateLimit.maxRequests,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
  );
  const writeLimiter = rateLimit({
    windowMs: config.rateLimit.windowMs,
    limit: config.rateLimit.maxWrites,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    identifier: 'writes',
  });

  app.use(express.static(PUBLIC_DIR, { index: false, maxAge: '1h' }));
  app.use(express.urlencoded({ extended: false, limit: '10kb', parameterLimit: 10 }));

  app.use(pagesRouter({ eventsApi, writeLimiter }));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
