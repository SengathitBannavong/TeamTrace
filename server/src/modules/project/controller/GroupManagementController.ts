import { Router } from 'express';
import { z } from 'zod';
import { groupIdParam, projectIdParam } from '../../../common/http/params.js';
import { authenticate, requireRole, sessionUser } from '../../../common/http/AuthMiddleware.js';
import { AppError } from '../../../common/http/errors.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { IGroupService } from '../service/GroupService.js';
import { projectStudentParam, transferLeaderBody } from './projectSchemas.js';

// The use cases set no Group name limit; 100 is the student_group.name column.
const groupNameBody = z.strictObject({ name: z.string().trim().min(1).max(100) });
// An empty string clears the field.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((text) => text || null)
    .optional();
// Limits are the student_group columns.
const groupEditBody = z
  .strictObject({
    name: groupNameBody.shape.name.optional(),
    topic: optionalText(200),
    description: optionalText(1000),
    documentUrl: optionalText(2048).refine(
      (url) => !url || z.url({ protocol: /^https?$/ }).safeParse(url).success,
      'Must be an http or https link',
    ),
  })
  .refine((edit) => Object.keys(edit).length > 0, 'Nothing to change');
const instructorGroupBody = groupNameBody.extend({ leaderId: z.uuid() });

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

  router.post(
    '/projects/:projectId/groups',
    signedIn,
    requireRole('STUDENT', 'INSTRUCTOR'),
    async (req, res) => {
      const { projectId } = projectIdParam.parse(req.params);
      const { id: userId, role } = sessionUser(res);
      if (role === 'INSTRUCTOR') {
        const { name, leaderId } = instructorGroupBody.parse(req.body);
        const group = await service.createGroupFor(userId, projectId, name, leaderId);
        res.status(201).json({ group });
        return;
      }
      const { name } = groupNameBody.parse(req.body);
      const group = await service.createGroup(userId, projectId, name);
      res.status(201).json({ group });
    },
  );

  router.patch('/groups/:groupId', signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    const edit = groupEditBody.parse(req.body);
    await service.updateGroup(groupId, sessionUser(res).id, edit);
    res.json({ group: { id: groupId, ...edit } });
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
