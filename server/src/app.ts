import express from 'express';
import { errorHandler, notFound } from './common/http/errors.js';
import { healthRouter } from './modules/health/controller/HealthController.js';
import type { IHealthService } from './modules/health/service/HealthService.js';

/** Services the routes need. main.ts builds the real ones; tests pass fakes. */
export type AppServices = { health: IHealthService };

export function createApp(services: AppServices) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  const api = express.Router();
  api.use(healthRouter(services.health));
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
