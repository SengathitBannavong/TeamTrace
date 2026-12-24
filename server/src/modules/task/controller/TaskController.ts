import { Router } from 'express';
import { z } from 'zod';
import { groupIdParam } from '../../../common/http/params.js';
import { authenticate, sessionUser } from '../../../common/http/AuthMiddleware.js';
import type { IAuthService } from '../../identity/service/AuthService.js';
import type { TaskComment } from '../domain/TaskComment.js';
import { isSafeTaskCommentLink } from '../domain/TaskComment.js';
import type { IPointSuggestionService } from '../service/PointSuggestionService.js';
import type { ITaskService, Task, TaskHistoryEntry } from '../service/TaskService.js';

const taskParam = z.object({ taskId: z.uuid() });

// spec/07-api.md → POST /groups/:groupId/tasks; PATCH takes any subset of the same fields.
const taskFields = {
  title: z.string().trim().min(3).max(200),
  description: z
    .string()
    .trim()
    .max(5000)
    .nullable()
    .transform((value) => value || null),
  deadline: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  complexityPoints: z.number().int(),
  assigneeMemberId: z.uuid(),
};
const createBody = z.strictObject({
  ...taskFields,
  description: taskFields.description.optional().transform((value) => value ?? null),
});
const updateBody = z
  .strictObject(taskFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: 'Nothing to change' });

// spec/07-api.md → POST /groups/:groupId/tasks/suggest-points
const suggestBody = z.strictObject({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().default(''),
});

// spec/07-api.md → POST /tasks/:taskId/return
const returnBody = z.strictObject({ reason: z.string().trim().min(5).max(500) });
const commentLink = z.string().trim().max(2048).url().refine(isSafeTaskCommentLink);
const commentBody = z.strictObject({
  content: z.string().trim().min(1).max(2000),
  links: z.array(commentLink).optional().default([]),
});

const toJson = (task: Task) => ({
  ...task,
  deadline: task.deadline.toISOString(),
  doneAt: task.doneAt?.toISOString() ?? null,
  createdAt: task.createdAt.toISOString(),
});

const historyJson = (entry: TaskHistoryEntry) => ({
  ...entry,
  changedAt: entry.changedAt.toISOString(),
});

const commentJson = (comment: TaskComment) => ({
  ...comment,
  createdAt: comment.createdAt.toISOString(),
});

// Role and Group relation are checked in the service; the controller only parses and maps.
export function taskRouter(
  service: ITaskService,
  auth: Pick<IAuthService, 'verifyToken'>,
  pointSuggestions?: IPointSuggestionService,
): Router {
  const router = Router();
  const signedIn = authenticate(auth);

  router.get('/groups/:groupId/tasks', signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    const board = await service.listTasks(groupId, sessionUser(res).id);
    res.json({ ...board, tasks: board.tasks.map(toJson) });
  });

  router.post('/groups/:groupId/tasks', signedIn, async (req, res) => {
    const { groupId } = groupIdParam.parse(req.params);
    const task = await service.createTask(groupId, sessionUser(res).id, createBody.parse(req.body));
    res.status(201).json({ task: toJson(task) });
  });

  // Not registered when the LLM is off, so the route answers 404 (spec/07-api.md).
  if (pointSuggestions) {
    router.post('/groups/:groupId/tasks/suggest-points', signedIn, async (req, res) => {
      const { groupId } = groupIdParam.parse(req.params);
      const input = suggestBody.parse(req.body);
      res.json(await pointSuggestions.suggest(groupId, sessionUser(res).id, input));
    });
  }

  router.get('/tasks/:taskId', signedIn, async (req, res) => {
    const { taskId } = taskParam.parse(req.params);
    const { task, history } = await service.getTask(taskId, sessionUser(res).id);
    res.json({ task: toJson(task), history: history.map(historyJson) });
  });

  router.patch('/tasks/:taskId', signedIn, async (req, res) => {
    const { taskId } = taskParam.parse(req.params);
    const patch = updateBody.parse(req.body);
    res.json({ task: toJson(await service.updateTask(taskId, sessionUser(res).id, patch)) });
  });

  router.delete('/tasks/:taskId', signedIn, async (req, res) => {
    const { taskId } = taskParam.parse(req.params);
    await service.deleteTask(taskId, sessionUser(res).id);
    res.status(204).end();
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

  router.get('/tasks/:taskId/comments', signedIn, async (req, res) => {
    const { taskId } = taskParam.parse(req.params);
    const comments = await service.listComments(taskId, sessionUser(res).id);
    res.json({ comments: comments.map(commentJson) });
  });

  router.post('/tasks/:taskId/comments', signedIn, async (req, res) => {
    const { taskId } = taskParam.parse(req.params);
    const { content, links } = commentBody.parse(req.body);
    const comment = await service.addComment(taskId, sessionUser(res).id, content, links);
    res.status(201).json({ comment: commentJson(comment) });
  });

  return router;
}
