import { Router } from 'express';
import { z } from 'zod';
import { groupIdParam } from '../../../common/http/params.js';
import { authenticate, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IGitRepositoryService } from '../service/GitRepositoryService.js';

const linkBody = z.strictObject({ githubRepoId: z.number().int().positive() });

// Role and Group relation are checked in the service; the controller only parses and maps.
export function gitRouter(
  service: IGitRepositoryService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);
  const path = '/groups/:groupId/repository';

  router.get(path, signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    res.json(await service.getRepositoryStatus(groupId, sessionUser(res).id));
  });

  router.get(`${path}/candidates`, signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    res.json({ repositories: await service.listCandidates(groupId, sessionUser(res).id) });
  });

  router.put(path, signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    const { githubRepoId } = linkBody.parse(req.body);
    const link = await service.linkRepository(groupId, sessionUser(res).id, githubRepoId);
    res.json({ repository: { fullName: link.fullName, linkStatus: link.linkStatus } });
  });

  router.delete(path, signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    await service.unlinkRepository(groupId, sessionUser(res).id);
    res.status(204).end();
  });

  router.post(`${path}/sync`, signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    res.status(202).json(await service.syncNow(groupId, sessionUser(res).id));
  });

  return router;
}
