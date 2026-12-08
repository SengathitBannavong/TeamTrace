import { Router } from 'express';
import { z } from 'zod';
import { authenticate, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../service/AuthService.js';
import type { IUserService } from '../service/UserService.js';
import { displayName, password } from './schemas.js';

const profileBody = z.object({ name: displayName });
const passwordBody = z.object({
  currentPassword: z.string().min(1).max(72),
  newPassword: password,
});

export function userRouter(service: IUserService, auth: Pick<IAuthService, 'verifyToken'>): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.patch('/me', signedIn, async (req, res) => {
    const user = await service.updateProfile(sessionUser(res).id, profileBody.parse(req.body));
    res.json({ user });
  });

  router.put('/me/password', signedIn, async (req, res) => {
    const body = passwordBody.parse(req.body);
    await service.changePassword(sessionUser(res).id, body.currentPassword, body.newPassword);
    res.status(204).end();
  });

  return router;
}
