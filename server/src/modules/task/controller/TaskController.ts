import { Router } from 'express';
import { z } from 'zod';
import { authenticate, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { ITaskService, Task } from '../service/TaskService.js';

const groupParam = z.object({ groupId: z.uuid() });
const taskParam = z.object({ taskId: z.uuid() });

// spec/07-api.md → POST /groups/:groupId/tasks
const createBody = z.strictObject({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(5000).nullish(),
  deadline: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  complexityPoints: z.number().int(),
  assigneeMemberId: z.uuid(),
});

// spec/07-api.md → POST /tasks/:taskId/return
const returnBody = z.strictObject({ reason: z.string().trim().min(5).max(500) });

const toJson = (task: Task) => ({
  ...task,
  deadline: task.deadline.toISOString(),
  doneAt: task.doneAt?.toISOString() ?? null,
  createdAt: task.createdAt.toISOString(),
});

// Role and Group relation are checked in the service; the controller only parses and maps.
export function taskRouter(service: ITaskService, auth: Pick<IAuthService, 'verifyToken'>): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.get('/groups/:groupId/tasks', signedIn, async (req, res) => {
    const { groupId } = groupParam.parse(req.params);
    const board = await service.listTasks(groupId, sessionUser(res).id);
    res.json({ ...board, tasks: board.tasks.map(toJson) });
  });

  router.post('/groups/:groupId/tasks', signedIn, async (req, res) => {
    const { groupId } = groupParam.parse(req.params);
    const body = createBody.parse(req.body);
    const task = await service.createTask(groupId, sessionUser(res).id, {
      ...body,
      description: body.description || null,
    });
    res.status(201).json({ task: toJson(task) });
  });

  router.post('/tasks/:taskId/start', signedIn, async (req, res) => {
    const { taskId } = taskParam.parse(req.params);
    res.json({ task: toJson(await service.startTask(taskId, sessionUser(res).id)) });
  });

  router.post('/tasks/:taskId/submit', signedIn, async (req, res) => {
    const { taskId } = taskParam.parse(req.params);
    res.json({ task: toJson(await service.submitForReview(taskId, sessionUser(res).id)) });
  });

  router.post('/tasks/:taskId/confirm', signedIn, async (req, res) => {
    const { taskId } = taskParam.parse(req.params);
    res.json({ task: toJson(await service.confirmDone(taskId, sessionUser(res).id)) });
  });

  router.post('/tasks/:taskId/return', signedIn, async (req, res) => {
    const { taskId } = taskParam.parse(req.params);
    const { reason } = returnBody.parse(req.body);
    res.json({ task: toJson(await service.returnTask(taskId, sessionUser(res).id, reason)) });
  });

  return router;
}
