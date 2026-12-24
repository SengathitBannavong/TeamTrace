import { Router } from 'express';
import { projectIdParam } from '../../../common/http/params.js';
import { authenticate, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IPeerReviewService } from '../service/PeerReviewService.js';
import {
  extendRoundBody,
  openRoundBody,
  roundIdParam,
  saveDraftBody,
} from './peerReviewSchemas.js';

const toJsonRound = (round: Awaited<ReturnType<IPeerReviewService['openRound']>>) => ({
  ...round,
  openedAt: round.openedAt.toISOString(),
  closesAt: round.closesAt.toISOString(),
  closedAt: round.closedAt?.toISOString() ?? null,
});

const toJsonSubmission = (submission: Awaited<ReturnType<IPeerReviewService['saveDraft']>>) => ({
  ...submission,
  submittedAt: submission.submittedAt?.toISOString() ?? null,
});

export function peerReviewRouter(
  service: IPeerReviewService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.post('/projects/:projectId/peer-review-rounds', signedIn, async (req, res) => {
    const { projectId } = projectIdParam.parse(req.params);
    const body = openRoundBody.parse(req.body);
    const round = await service.openRound(projectId, sessionUser(res).id, body);
    res.status(201).json({ round: toJsonRound(round) });
  });

  router.get('/projects/:projectId/peer-review-rounds', signedIn, async (req, res) => {
    const { projectId } = projectIdParam.parse(req.params);
    const rounds = await service.listRounds(projectId, sessionUser(res).id);
    res.json({ items: rounds.map(toJsonRound) });
  });

  router.get('/projects/:projectId/my-peer-review-results', signedIn, async (req, res) => {
    const { projectId } = projectIdParam.parse(req.params);
    res.json({ results: await service.listMyResults(projectId, sessionUser(res).id) });
  });

  router.patch('/peer-review-rounds/:roundId', signedIn, async (req, res) => {
    const { roundId } = roundIdParam.parse(req.params);
    const { closesAt } = extendRoundBody.parse(req.body);
    const round = await service.extendRound(roundId, sessionUser(res).id, closesAt);
    res.json({ round: toJsonRound(round) });
  });

  router.post('/peer-review-rounds/:roundId/close', signedIn, async (req, res) => {
    const { roundId } = roundIdParam.parse(req.params);
    const round = await service.closeRound(roundId, sessionUser(res).id);
    res.json({ round: toJsonRound(round) });
  });

  router.get('/peer-review-rounds/:roundId/progress', signedIn, async (req, res) => {
    const { roundId } = roundIdParam.parse(req.params);
    const progress = await service.getProgress(roundId, sessionUser(res).id);
    res.json(progress);
  });

  router.get('/peer-review-rounds/:roundId/my-submission', signedIn, async (req, res) => {
    const { roundId } = roundIdParam.parse(req.params);
    const mine = await service.getMySubmission(roundId, sessionUser(res).id);
    res.json({
      round: toJsonRound(mine.round),
      submission: mine.submission ? toJsonSubmission(mine.submission) : null,
      ratees: mine.ratees,
    });
  });

  router.put('/peer-review-rounds/:roundId/my-submission', signedIn, async (req, res) => {
    const { roundId } = roundIdParam.parse(req.params);
    const body = saveDraftBody.parse(req.body);
    const submission = await service.saveDraft(roundId, sessionUser(res).id, body);
    res.json({ submission: toJsonSubmission(submission) });
  });

  router.post('/peer-review-rounds/:roundId/my-submission/submit', signedIn, async (req, res) => {
    const { roundId } = roundIdParam.parse(req.params);
    const submission = await service.submit(roundId, sessionUser(res).id);
    res.json({ submission: toJsonSubmission(submission) });
  });

  return router;
}
