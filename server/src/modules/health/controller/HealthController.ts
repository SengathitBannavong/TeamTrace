import { Router } from 'express';
import type { IHealthService } from '../service/HealthService.js';

// Guest endpoint: GET /api/v1/health. Controllers parse input (zod), check permissions and
// call the service; they hold no business rules.
export function healthRouter(service: IHealthService): Router {
  const router = Router();
  router.get('/health', async (_req, res) => {
    const health = await service.check();
    res.status(health.status === 'ok' ? 200 : 503).json(health);
  });
  return router;
}
