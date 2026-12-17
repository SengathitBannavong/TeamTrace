import { Router } from 'express';
import { z } from 'zod';
import { authenticate, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../service/AuthService.js';
import type { INotificationService } from '../service/NotificationService.js';

const idParam = z.object({ id: z.uuid() });
const listQuery = z.object({ unread: z.enum(['true', 'false']).optional() });

export function notificationRouter(
  service: INotificationService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.get('/notifications', signedIn, async (req, res) => {
    const { unread } = listQuery.parse(req.query);
    res.json(await service.list(sessionUser(res).id, unread === 'true'));
  });

  router.patch('/notifications/:id/read', signedIn, async (req, res) => {
    const { id } = idParam.parse(req.params);
    const notification = await service.markRead(id, sessionUser(res).id);
    res.json({ notification });
  });

  return router;
}
