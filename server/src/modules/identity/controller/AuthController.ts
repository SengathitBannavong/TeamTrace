import { Router } from 'express';
import { z } from 'zod';
import {
  authenticate,
  SESSION_COOKIE,
  sessionCookieOptions,
  sessionToken,
  sessionUser,
} from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../service/AuthService.js';

const email = z.string().trim().toLowerCase().pipe(z.email().max(255));
// 72 is bcrypt's input limit (spec/07-api.md, POST /auth/login).
const password = z.string().min(8).max(72);

const registerBody = z.object({ name: z.string().trim().min(1).max(100), email, password });
const loginBody = z.object({ email, password });

export function authRouter(service: IAuthService): Router {
  const router = Router();
  const signedIn = authenticate(service);

  router.post('/auth/register', async (req, res) => {
    const user = await service.register(registerBody.parse(req.body));
    res.status(201).json({ user });
  });

  router.post('/auth/login', async (req, res) => {
    const body = loginBody.parse(req.body);
    const { token, expiresAt, user } = await service.login(body.email, body.password);
    res.cookie(SESSION_COOKIE, token, { ...sessionCookieOptions, expires: expiresAt });
    res.json({ user });
  });

  router.post('/auth/logout', signedIn, async (_req, res) => {
    await service.logout(sessionToken(res));
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions);
    res.status(204).end();
  });

  router.get('/auth/me', signedIn, (_req, res) => {
    res.json({ user: sessionUser(res) });
  });

  return router;
}
