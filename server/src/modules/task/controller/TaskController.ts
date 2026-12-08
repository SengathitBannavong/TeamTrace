import { Router } from 'express';
import { z } from 'zod';
import { authenticate, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { ITaskService } from '../service/TaskService.js';

const groupParams = z.object({ groupId: z.string().uuid() });

const createTaskBody = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(5000).nullable().optional(),
  deadline: z
    .string()
    .trim()
    .min(1)
    .transform((value) => new Date(value))
    .refine((date) => !Number.isNaN(date.getTime()), { message: 'Invalid deadline date' }),
  complexityPoints: z
    .number()
    .int()
    .refine((v) => v === 1 || v === 2 || v === 3 || v === 5, {
      message: 'Complexity Points must be 1, 2, 3, or 5',
    }),
  assigneeMemberId: z.string().uuid(),
});

export function taskRouter(
  service: ITaskService,
  auth: Pick<IAuthService, 'verifyToken'>,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.get('/groups/:groupId/tasks', signedIn, async (req, res) => {
    const { groupId } = groupParams.parse(req.params);
    const tasks = await service.listTasks(groupId, sessionUser(res).id);
    res.json({ tasks });
  });

  router.post('/groups/:groupId/tasks', signedIn, async (req, res) => {
    const { groupId } = groupParams.parse(req.params);
    const body = createTaskBody.parse(req.body);
    const task = await service.createTask({
      groupId,
      actorId: sessionUser(res).id,
      title: body.title,
      description: body.description ? body.description : null,
      deadline: body.deadline,
      complexityPoints: body.complexityPoints,
      assigneeMemberId: body.assigneeMemberId,
    });
    res.status(201).json({ task });
  });

  return router;
}
