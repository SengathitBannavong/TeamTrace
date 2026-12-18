import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IContributionAnalysisService } from '../service/ContributionAnalysisService.js';

const projectIdParam = z.object({ projectId: z.uuid() });
const runIdParam = z.object({ runId: z.uuid() });
const memberParams = z.object({ groupId: z.uuid(), memberId: z.uuid() });

// spec/07-api.md names this ReportController; it grows into the report endpoints in T60.
export function analysisRouter(
  service: IContributionAnalysisService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.post(
    '/projects/:projectId/analysis-runs',
    signedIn,
    requireRole('INSTRUCTOR'),
    async (req, res) => {
      const { projectId } = projectIdParam.parse(req.params);
      const run = await service.runAnalysis(projectId, 'MANUAL', sessionUser(res).id);
      res.status(202).json({ analysisRunId: run.id, status: run.status });
    },
  );

  router.get('/analysis-runs/:runId', signedIn, requireRole('INSTRUCTOR'), async (req, res) => {
    const { runId } = runIdParam.parse(req.params);
    const run = await service.getRun(runId, sessionUser(res).id);
    res.json({
      status: run.status,
      mode: run.mode,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      newFlags: run.newFlags,
    });
  });

  router.get('/groups/:groupId/members/:memberId/report', signedIn, async (req, res) => {
    const { groupId, memberId } = memberParams.parse(req.params);
    res.json(await service.getMemberReport(groupId, memberId, sessionUser(res).id));
  });

  return router;
}
