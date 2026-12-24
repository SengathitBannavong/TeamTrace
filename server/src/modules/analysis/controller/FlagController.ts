import { Router } from 'express';
import { z } from 'zod';
import { projectIdParam } from '../../../common/http/params.js';
import { authenticate, requireRole, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IFlagReviewService } from '../service/FlagReviewService.js';

const flagIdParam = z.object({ flagId: z.uuid() });
const listQuery = z.object({
  status: z
    .enum(['OPEN', 'AWAITING_EXPLANATION', 'CONFIRMED', 'REJECTED', 'AUTO_CLOSED'])
    .optional(),
});
const text = (min: number) => z.string().trim().min(min).max(2000);
const decisionBody = z.strictObject({ reason: text(10), version: z.int().min(0) });
const requestBody = z.strictObject({ content: text(10), version: z.int().min(0) });
const explanationBody = z.strictObject({
  content: text(1),
  evidenceLink: z
    .url({ protocol: /^https$/ })
    .max(500)
    .optional(),
});

export function flagRouter(
  service: IFlagReviewService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);
  const instructor = [signedIn, requireRole('INSTRUCTOR')];

  router.get('/projects/:projectId/flags', ...instructor, async (req, res) => {
    const { projectId } = projectIdParam.parse(req.params);
    const { status } = listQuery.parse(req.query);
    res.json({ flags: await service.listFlags(projectId, sessionUser(res).id, status) });
  });

  router.get('/me/flags', signedIn, requireRole('STUDENT'), async (_req, res) => {
    res.json({ flags: await service.listForStudent(sessionUser(res).id) });
  });

  router.get('/flags/:flagId', signedIn, async (req, res) => {
    const { flagId } = flagIdParam.parse(req.params);
    res.json(await service.getFlag(flagId, sessionUser(res).id));
  });

  router.get('/flags/:flagId/explanation', signedIn, async (req, res) => {
    const { flagId } = flagIdParam.parse(req.params);
    res.json(await service.getExplanation(flagId, sessionUser(res).id));
  });

  router.post('/flags/:flagId/confirm', ...instructor, async (req, res) => {
    const { flagId } = flagIdParam.parse(req.params);
    const { reason, version } = decisionBody.parse(req.body);
    res.json({ flag: await service.confirmFlag(flagId, sessionUser(res).id, reason, version) });
  });

  router.post('/flags/:flagId/reject', ...instructor, async (req, res) => {
    const { flagId } = flagIdParam.parse(req.params);
    const { reason, version } = decisionBody.parse(req.body);
    res.json({ flag: await service.rejectFlag(flagId, sessionUser(res).id, reason, version) });
  });

  router.post('/flags/:flagId/reopen', ...instructor, async (req, res) => {
    const { flagId } = flagIdParam.parse(req.params);
    const { reason, version } = decisionBody.parse(req.body);
    res.json({ flag: await service.reopenFlag(flagId, sessionUser(res).id, reason, version) });
  });

  router.post('/flags/:flagId/request-explanation', ...instructor, async (req, res) => {
    const { flagId } = flagIdParam.parse(req.params);
    const { content, version } = requestBody.parse(req.body);
    const flag = await service.requestExplanation(flagId, sessionUser(res).id, content, version);
    res.json({ flag });
  });

  router.post('/flags/:flagId/explanations', signedIn, requireRole('STUDENT'), async (req, res) => {
    const { flagId } = flagIdParam.parse(req.params);
    const { content, evidenceLink } = explanationBody.parse(req.body);
    const explanation = await service.submitExplanation(
      flagId,
      sessionUser(res).id,
      content,
      evidenceLink,
    );
    res.status(201).json({ explanation });
  });

  return router;
}
