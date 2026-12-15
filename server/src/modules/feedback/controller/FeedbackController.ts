import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IFeedbackService } from '../service/FeedbackService.js';

const groupIdParam = z.object({ groupId: z.uuid() });
const projectIdParam = z.object({ projectId: z.uuid() });
const sendFeedbackBody = z.strictObject({
  content: z.string().trim().min(1).max(2000),
  studentId: z.uuid().optional(),
});

export function feedbackRouter(
  service: IFeedbackService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.get(
    '/projects/:projectId/feedback/recipients',
    signedIn,
    requireRole('INSTRUCTOR'),
    async (req, res) => {
      const { projectId } = projectIdParam.parse(req.params);
      const groups = await service.listRecipients(projectId, sessionUser(res).id);
      res.json({ groups });
    },
  );

  router.post(
    '/groups/:groupId/feedback',
    signedIn,
    requireRole('INSTRUCTOR'),
    async (req, res) => {
      const { groupId } = groupIdParam.parse(req.params);
      const body = sendFeedbackBody.parse(req.body);
      const feedback = await service.send(
        sessionUser(res).id,
        groupId,
        body.content,
        body.studentId,
      );
      res.status(201).json({ feedback });
    },
  );

  router.get('/groups/:groupId/feedback', signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    const feedback = await service.listForGroup(groupId, sessionUser(res).id);
    res.json({ feedback });
  });

  router.get('/me/feedback', signedIn, requireRole('STUDENT'), async (_req, res) => {
    const feedback = await service.listMine(sessionUser(res).id);
    res.json({ feedback });
  });

  return router;
}
