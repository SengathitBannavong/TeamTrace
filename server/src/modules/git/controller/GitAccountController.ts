import { Router } from 'express';
import { z } from 'zod';
import {
  SESSION_COOKIE,
  authenticate,
  requireRole,
  sessionUser,
} from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IGitAccountService } from '../service/GitAccountService.js';

const startQuery = z.object({ returnTo: z.string().optional() });

// US-22 / UC07. Endpoints are Student-only (spec/07-api.md → M4).
export function gitAccountRouter(
  service: IGitAccountService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const student = [authenticate(auth), requireRole('STUDENT')];

  router.get('/github/oauth/start', ...student, (req, res) => {
    const { returnTo } = startQuery.parse(req.query);
    res.redirect(service.buildAuthorizeUrl(sessionUser(res).id, returnTo));
  });

  // GitHub sends the browser back with a top-level GET, so the SameSite=Lax session cookie is sent.
  // Failures redirect to the web app instead of returning a JSON error page.
  router.get('/github/oauth/callback', async (req, res) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    const user = typeof token === 'string' ? await auth.verifyToken(token).catch(() => null) : null;
    if (!user) return res.redirect('/login');
    if (user.role !== 'STUDENT') return res.redirect('/?github=error');
    res.redirect(await service.completeCallback(user.id, req.query));
  });

  router.get('/me/github', ...student, async (_req, res) => {
    const account = await service.getAccount(sessionUser(res).id);
    res.json({ githubLogin: account.githubLogin, linkedAt: account.linkedAt });
  });

  router.delete('/me/github', ...student, async (_req, res) => {
    await service.unlinkAccount(sessionUser(res).id);
    res.status(204).end();
  });

  return router;
}
