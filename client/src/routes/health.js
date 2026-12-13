import { Router } from 'express';

export const HEALTH_PATHS = ['/healthz', '/readyz'];

/**
 * - GET /healthz  liveness: the process is up and serving HTTP.
 * - GET /readyz   readiness: false while shutting down.
 *
 * Neither checks the backend API: if it is down, restarting or removing the
 * web pods would not help, and the pages already show a friendly error.
 */
export function healthRouter({ version, isReady }) {
  const router = Router();

  router.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/readyz', (_req, res) => {
    if (isReady()) {
      res.json({ status: 'ready' });
    } else {
      res.status(503).json({ status: 'shutting down' });
    }
  });

  router.get('/version', (_req, res) => {
    res.json({ version });
  });

  return router;
}
