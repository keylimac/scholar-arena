import express from 'express';
import helmet from 'helmet';
import type { HealthResponse } from '@scholar/shared';
export function createApp(databaseConnected: () => boolean = () => false) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.get('/api/health', (_req, res) => {
    const connected = databaseConnected();
    const response: HealthResponse = {
      service: 'scholar-api', status: connected ? 'ok' : 'degraded',
      database: connected ? 'connected' : 'disconnected'
    };
    res.status(connected ? 200 : 503).json(response);
  });
  // Feature routers belong here after their authorization and tests are implemented.
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not implemented.' } });
  });
  const errorHandler: express.ErrorRequestHandler = (error, _req, res, _next) => {
    void _next;
    const status = typeof error.status === 'number' && error.status >= 400 && error.status < 500 ? error.status : 500;
    res.status(status).json({ error: { code: 'REQUEST_FAILED', message: status === 500 ? 'Internal server error.' : 'Invalid request.' } });
  };
  app.use(errorHandler);
  return app;
}
