import { Router } from 'express';
import { z } from 'zod';
import { authenticate, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IProjectTeamService } from '../service/ProjectTeamService.js';

const groupParams = z.object({ groupId: z.string().uuid() });

export function groupRouter(
  service: IProjectTeamService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.get('/groups/mine', signedIn, async (_req, res) => {
    const groups = await service.listGroupsForUser(sessionUser(res).id);
    res.json({ groups });
  });

  router.get('/groups/:groupId', signedIn, async (req, res) => {
    const { groupId } = groupParams.parse(req.params);
    const group = await service.getGroupDetail(groupId, sessionUser(res).id);
    res.json({ group });
  });

  return router;
}
