import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, sessionUser } from '../../../common/http/AuthMiddleware.js';
import { AppError } from '../../../common/http/errors.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IGroupService } from '../service/GroupService.js';
import {
  groupIdParam,
  projectIdParam,
  projectStudentParam,
  transferLeaderBody,
} from './projectSchemas.js';

// The use cases set no Group name limit; 100 is the student_group.name column.
const groupNameBody = z.strictObject({ name: z.string().trim().min(1).max(100) });

// spec/07-api.md names this GroupController.create; it lives here until US-15's GroupController lands.
export function groupManagementRouter(
  service: IGroupService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.get('/projects/:projectId/groups', signedIn, async (req, res) => {
    const { projectId } = projectIdParam.parse(req.params);
    const userId = sessionUser(res).id;
    const groups = await service.listProjectGroups(projectId, userId);
    if (!groups) throw new AppError('NOT_FOUND', 'Project not found');
    const ungrouped = await service.listUngroupedStudents(projectId, userId);
    res.json(ungrouped ? { groups, ungrouped } : { groups });
  });

  router.post('/projects/:projectId/groups', signedIn, requireRole('STUDENT'), async (req, res) => {
    const { projectId } = projectIdParam.parse(req.params);
    const { name } = groupNameBody.parse(req.body);
    const group = await service.createGroup(sessionUser(res).id, projectId, name);
    res.status(201).json({ group });
  });

  router.patch('/groups/:groupId', signedIn, requireRole('STUDENT'), async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    const { name } = groupNameBody.parse(req.body);
    res.json({ group: await service.renameGroup(groupId, sessionUser(res).id, name) });
  });

  router.delete('/groups/:groupId', signedIn, requireRole('STUDENT'), async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    await service.deleteGroup(groupId, sessionUser(res).id);
    res.status(204).end();
  });

  router.delete(
    '/projects/:projectId/students/:userId/group',
    signedIn,
    requireRole('INSTRUCTOR'),
    async (req, res) => {
      const { projectId, userId } = projectStudentParam.parse(req.params);
      await service.removeStudent(projectId, sessionUser(res).id, userId);
      res.status(204).end();
    },
  );

  router.put('/groups/:groupId/leader', signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    const { newLeaderId } = transferLeaderBody.parse(req.body);
    await service.transferLeader(groupId, sessionUser(res).id, newLeaderId);
    res.json({ groupId, leaderId: newLeaderId });
  });

  router.post('/groups/:groupId/leave', signedIn, requireRole('STUDENT'), async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    const result = await service.leaveGroup(groupId, sessionUser(res).id);
    res.json(result);
  });

  return router;
}
