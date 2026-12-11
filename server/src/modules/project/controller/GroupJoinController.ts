import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IGroupJoinService } from '../service/GroupJoinService.js';

const groupParamsSchema = z.object({ groupId: z.string().uuid() });
const requestParamsSchema = z.object({ requestId: z.string().uuid() });

export function groupJoinRouter(
  service: IGroupJoinService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);
  const student = requireRole('STUDENT');

  router.post('/groups/:groupId/join-requests', signedIn, student, async (req, res) => {
    const { groupId } = groupParamsSchema.parse(req.params);
    const joinRequest = await service.requestJoin(groupId, sessionUser(res).id);
    res.status(201).json(joinRequest);
  });

  router.delete('/join-requests/:requestId', signedIn, student, async (req, res) => {
    const { requestId } = requestParamsSchema.parse(req.params);
    const joinRequest = await service.cancelJoinRequest(requestId, sessionUser(res).id);
    res.json(joinRequest);
  });

  router.get('/groups/:groupId/join-requests', signedIn, student, async (req, res) => {
    const { groupId } = groupParamsSchema.parse(req.params);
    const items = await service.listJoinRequests(groupId, sessionUser(res).id);
    res.json({ items });
  });

  router.post('/join-requests/:requestId/approve', signedIn, student, async (req, res) => {
    const { requestId } = requestParamsSchema.parse(req.params);
    const joinRequest = await service.approveJoinRequest(requestId, sessionUser(res).id);
    res.json(joinRequest);
  });

  router.post('/join-requests/:requestId/reject', signedIn, student, async (req, res) => {
    const { requestId } = requestParamsSchema.parse(req.params);
    const joinRequest = await service.rejectJoinRequest(requestId, sessionUser(res).id);
    res.json(joinRequest);
  });

  return router;
}
