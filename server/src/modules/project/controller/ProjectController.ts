import { Router } from 'express';
import { authenticate, requireRole, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IProjectService, ProjectDetail } from '../service/ProjectService.js';
import { createProjectBody, projectIdParam, updateProjectBody } from './projectSchemas.js';

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

const toJson = (p: ProjectDetail) => ({
  ...p,
  startDate: isoDay(p.startDate),
  endDate: isoDay(p.endDate),
});

export function projectRouter(
  service: IProjectService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.post('/projects', signedIn, requireRole('INSTRUCTOR'), async (req, res) => {
    const project = await service.createProject(
      sessionUser(res).id,
      createProjectBody.parse(req.body),
    );
    res.status(201).json({ project: toJson(project) });
  });

  router.patch('/projects/:projectId', signedIn, requireRole('INSTRUCTOR'), async (req, res) => {
    const { projectId } = projectIdParam.parse(req.params);
    const project = await service.updateProject(
      sessionUser(res).id,
      projectId,
      updateProjectBody.parse(req.body),
    );
    res.json({ project: toJson(project) });
  });

  return router;
}
