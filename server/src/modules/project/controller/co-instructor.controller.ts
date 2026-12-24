import { Router } from 'express';
import { z } from 'zod';
import { projectIdParam } from '../../../common/http/params.js';
import { authenticate, requireRole, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IProjectService } from '../service/ProjectService.js';

const addInstructorBody = z.strictObject({ email: z.email().trim().toLowerCase() });
const instructorParams = z.object({ projectId: z.uuid(), userId: z.uuid() });

export function coInstructorRouter(
  service: Pick<IProjectService, 'addInstructor' | 'removeInstructor'>,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.post(
    '/projects/:projectId/instructors',
    signedIn,
    requireRole('INSTRUCTOR'),
    async (req, res) => {
      const { projectId } = projectIdParam.parse(req.params);
      const { email } = addInstructorBody.parse(req.body);
      const instructor = await service.addInstructor(sessionUser(res).id, projectId, email);
      res.status(201).json({ instructor });
    },
  );

  router.delete(
    '/projects/:projectId/instructors/:userId',
    signedIn,
    requireRole('INSTRUCTOR'),
    async (req, res) => {
      const { projectId, userId } = instructorParams.parse(req.params);
      await service.removeInstructor(sessionUser(res).id, projectId, userId);
      res.status(204).end();
    },
  );

  return router;
}
