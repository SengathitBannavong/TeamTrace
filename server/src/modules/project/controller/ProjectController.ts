import { Router } from 'express';
import { z } from 'zod';
import { projectIdParam } from '../../../common/http/params.js';
import { authenticate, requireRole, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import { closingDate } from '../domain/ProjectConfig.js';
import type { IProjectService, ProjectDetail } from '../service/ProjectService.js';
import type { IGroupService } from '../service/GroupService.js';
import { coInstructorRouter } from './co-instructor.controller.js';
import {
  createProjectBody,
  joinProjectBody,
  updateProjectBody,
  groupingLockBody,
  assignStudentBody,
  deleteProjectBody,
} from './projectSchemas.js';

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

const toJson = (p: ProjectDetail) => ({
  ...p,
  startDate: isoDay(p.startDate),
  endDate: isoDay(p.endDate),
  closesAt: isoDay(closingDate(p.endDate)),
});

export function projectRouter(
  service: IProjectService,
  auth: Pick<IAuthService, 'verifyToken'>,
  groupManagement?: IGroupService,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.use(coInstructorRouter(service, auth));

  router.post('/projects', signedIn, requireRole('INSTRUCTOR'), async (req, res) => {
    const project = await service.createProject(
      sessionUser(res).id,
      createProjectBody.parse(req.body),
    );
    res.status(201).json({ project: toJson(project) });
  });

  router.get('/projects', signedIn, async (req, res) => {
    const projects = await service.listForUser(sessionUser(res).id);
    res.json({ projects: projects.map(toJson) });
  });

  router.post('/projects/join', signedIn, requireRole('STUDENT'), async (req, res) => {
    const { joinCode } = joinProjectBody.parse(req.body);
    const project = await service.joinByCode(sessionUser(res).id, joinCode);
    res.status(200).json({ project: toJson(project) });
  });

  router.get('/projects/:projectId', signedIn, async (req, res) => {
    const { projectId } = projectIdParam.parse(req.params);
    const project = await service.getProject(sessionUser(res).id, projectId);
    res.json({ project: toJson(project) });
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

  router.post(
    '/projects/:projectId/close',
    signedIn,
    requireRole('INSTRUCTOR'),
    async (req, res) => {
      const { projectId } = projectIdParam.parse(req.params);
      const project = await service.closeProject(sessionUser(res).id, projectId);
      res.json({ project: toJson(project) });
    },
  );

  router.post(
    '/projects/:projectId/join-code',
    signedIn,
    requireRole('INSTRUCTOR'),
    async (req, res) => {
      const { projectId } = projectIdParam.parse(req.params);
      const project = await service.regenerateJoinCode(sessionUser(res).id, projectId);
      res.json({ project: toJson(project) });
    },
  );

  router.delete('/projects/:projectId', signedIn, requireRole('INSTRUCTOR'), async (req, res) => {
    const { projectId } = projectIdParam.parse(req.params);
    const { confirmationName } = deleteProjectBody.parse(req.body);
    await service.deleteProject(sessionUser(res).id, projectId, confirmationName);
    res.status(204).end();
  });

  router.put(
    '/projects/:projectId/grouping-lock',
    signedIn,
    requireRole('INSTRUCTOR'),
    async (req, res) => {
      if (!groupManagement) throw new Error('Group management service is not configured');
      const { projectId } = projectIdParam.parse(req.params);
      const { locked } = groupingLockBody.parse(req.body);
      const result = await groupManagement.setGroupingLock(projectId, sessionUser(res).id, locked);
      res.json(result);
    },
  );

  router.put(
    '/projects/:projectId/students/:userId/group',
    signedIn,
    requireRole('INSTRUCTOR'),
    async (req, res) => {
      if (!groupManagement) throw new Error('Group management service is not configured');
      const { projectId } = projectIdParam.parse(req.params);
      const { userId } = z.object({ userId: z.uuid() }).parse(req.params);
      const { targetGroupId } = assignStudentBody.parse(req.body);
      const result = await groupManagement.assignStudent(
        projectId,
        sessionUser(res).id,
        userId,
        targetGroupId,
      );
      res.json(result);
    },
  );

  return router;
}
