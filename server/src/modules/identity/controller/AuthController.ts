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
import { displayName, email, password, studentCode } from './schemas.js';

// A Student must give the MSSV; an Instructor, who has none, sends null (UC21).
const registerBody = z.object({
  name: displayName,
  email,
  password,
  studentCode: studentCode.nullable(),
});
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
