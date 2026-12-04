import { Router } from 'express';
import type { IHealthService } from '../service/HealthService.js';

export function healthRouter(service: IHealthService): Router {
  const router = Router();
  router.get('/health', async (_req, res) => {
    const health = await service.check();
    res.status(health.status === 'ok' ? 200 : 503).json(health);
  });
  return router;
}
