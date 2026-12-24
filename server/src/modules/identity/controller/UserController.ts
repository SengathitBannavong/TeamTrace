import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../service/AuthService.js';
import type { IUserService } from '../service/UserService.js';
import { displayName, password, studentCode } from './schemas.js';

const profileBody = z.object({ name: displayName, studentCode: studentCode.optional() });
const passwordBody = z.object({
  currentPassword: z.string().min(1).max(72),
  newPassword: password,
});
const roleBody = z.object({ role: z.enum(['STUDENT', 'INSTRUCTOR']) });
const lockBody = z.object({ locked: z.boolean() });
const listQuery = z.object({
  q: z.string().trim().optional(),
  role: z.enum(['STUDENT', 'INSTRUCTOR', 'ADMIN']).optional(),
});
const userIdParam = z.object({ userId: z.uuid() });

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

  router.get('/admin/users', signedIn, requireRole('ADMIN'), async (req, res) => {
    const { q, role } = listQuery.parse(req.query);
    res.json({ users: await service.listUsers({ q: q || undefined, role }) });
  });

  router.patch('/admin/users/:userId/role', signedIn, requireRole('ADMIN'), async (req, res) => {
    const { userId } = userIdParam.parse(req.params);
    const { role } = roleBody.parse(req.body);
    const user = await service.setRole(sessionUser(res).id, userId, role);
    res.json({ user });
  });

  router.patch('/admin/users/:userId/lock', signedIn, requireRole('ADMIN'), async (req, res) => {
    const { userId } = userIdParam.parse(req.params);
    const { locked } = lockBody.parse(req.body);
    const user = await service.setLocked(sessionUser(res).id, userId, locked);
    res.json({ user });
  });

  return router;
}
