import http from 'node:http';

/**
 * Starts an HTTP server for `app` and wires up graceful shutdown.
 *
 * On SIGTERM/SIGINT (what Kubernetes sends before killing a pod) we:
 *   1. call `onShutdownStart` so the readiness probe starts failing,
 *   2. stop accepting new connections and let in-flight requests finish,
 *   3. force-close remaining connections after `shutdownTimeoutMs`.
 */
export function startHttpServer(app, { port, logger, shutdownTimeoutMs, onShutdownStart = () => {} }) {
  const server = http.createServer(app);

  // Bound how long a slow client can hold a connection open (slowloris).
  server.headersTimeout = 20_000;
  server.requestTimeout = 30_000;

  server.on('error', (err) => {
    logger.error('HTTP server error', { err });
    process.exit(1);
  });

  server.listen(port, () => {
    logger.info('HTTP server listening', { port });
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutdown started', { signal });
    onShutdownStart();

    const forceTimer = setTimeout(() => {
      logger.warn('Shutdown timed out; closing remaining connections');
      server.closeAllConnections();
    }, shutdownTimeoutMs);
    forceTimer.unref();

    server.close((err) => {
      if (err) {
        logger.error('Error while closing HTTP server', { err });
        process.exit(1);
      }
      logger.info('Shutdown complete');
      process.exit(0);
    });
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { err: reason });
    process.exit(1);
  });
  process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception', { err });
    process.exit(1);
  });

  return server;
}
