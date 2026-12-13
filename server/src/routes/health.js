import { Router } from 'express';

export const HEALTH_PATHS = ['/', '/healthz', '/readyz'];

/**
 * - GET /healthz  liveness: the process is up and serving HTTP.
 * - GET /readyz   readiness: false while shutting down, so Kubernetes stops
 *                 routing new traffic to this pod before it exits.
 * - GET /version  the deployed application version.
 * - GET /         kept for backwards compatibility with existing health checks.
 */
export function healthRouter({ version, isReady }) {
  const router = Router();

  router.get(['/', '/healthz'], (_req, res) => {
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
