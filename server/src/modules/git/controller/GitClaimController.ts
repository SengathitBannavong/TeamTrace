import { Router } from 'express';
import { z } from 'zod';
import { groupIdParam } from '../../../common/http/params.js';
import { authenticate, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IGitClaimService } from '../service/GitClaimService.js';

const claimParam = z.object({ claimId: z.uuid() });
// Git accepts any text as an author email, so only the length is checked (git_commit.author_email).
const claimBody = z.strictObject({ email: z.string().min(1).max(255) });

// UC12, UC33. Roles and Group relation are checked in the service.
export function gitClaimRouter(
  service: IGitClaimService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.get('/groups/:groupId/unattributed-commits', signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    res.json({ emails: await service.listUnattributed(groupId, sessionUser(res).id) });
  });

  router.get('/groups/:groupId/email-claims', signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    res.json({ claims: await service.listClaims(groupId, sessionUser(res).id) });
  });

  router.post('/groups/:groupId/email-claims', signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    const { email } = claimBody.parse(req.body);
    res.status(201).json({ claim: await service.claimEmail(groupId, sessionUser(res).id, email) });
  });

  router.post('/email-claims/:claimId/approve', signedIn, async (req, res) => {
    const { claimId } = claimParam.parse(req.params);
    res.json({ claim: await service.approveClaim(claimId, sessionUser(res).id) });
  });

  router.post('/email-claims/:claimId/reject', signedIn, async (req, res) => {
    const { claimId } = claimParam.parse(req.params);
    res.json({ claim: await service.rejectClaim(claimId, sessionUser(res).id) });
  });

  return router;
}
