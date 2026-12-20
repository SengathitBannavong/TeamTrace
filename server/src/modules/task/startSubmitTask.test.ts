import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { TaskSubmittedEvent } from '../../common/event/TaskEvents.js';
import { TaskQuery } from './service/TaskQuery.js';
import { NOW, buildTaskApp, type Account } from './testing/taskApp.js';

let t: ReturnType<typeof buildTaskApp>;

beforeEach(() => {
  t = buildTaskApp();
});

const move = (who: Account | null, taskId: string, action: 'start' | 'submit') => {
  const req = request(t.app).post(`/api/v1/tasks/${taskId}/${action}`);
  return who ? req.set('Cookie', who.cookie) : req;
};
const statusOf = (taskId: string) => t.tasks.rows.find((r) => r.id === taskId)?.status;

describe('POST /tasks/:taskId/start and /submit (US-19)', () => {
  it('lets the assignee move their Task To Do → In Progress → In Review (AC1)', async () => {
    const taskId = await t.addTask(t.member);

    const started = await move(t.member, taskId, 'start');
    expect(started.status).toBe(200);
    expect(started.body.task).toMatchObject({ id: taskId, status: 'IN_PROGRESS', doneAt: null });

    const submitted = await move(t.member, taskId, 'submit');
    expect(submitted.status).toBe(200);
    expect(submitted.body.task.status).toBe('IN_REVIEW');
  });

  it('records the time and the actor of every change (AC4)', async () => {
    const taskId = await t.addTask(t.member);
    await move(t.member, taskId, 'start');
    await move(t.member, taskId, 'submit');

    expect(t.tasks.logs).toEqual([
      {
        taskId,
        fromStatus: 'TODO',
        toStatus: 'IN_PROGRESS',
        actorId: t.member.id,
        changedAt: NOW,
        reason: null,
      },
      {
        taskId,
        fromStatus: 'IN_PROGRESS',
        toStatus: 'IN_REVIEW',
        actorId: t.member.id,
        changedAt: NOW,
        reason: null,
      },
    ]);
  });

  it('notifies the Group Leader when a member submits', async () => {
    const taskId = await t.addTask(t.member, 'IN_PROGRESS');
    await move(t.member, taskId, 'submit');

    expect(t.events.published).toEqual([
      new TaskSubmittedEvent(taskId, t.groupId, 'Viết API đăng nhập', t.member.id, [t.leader.id]),
    ]);
  });

  it("notifies the other members when the Leader submits the Leader's own Task", async () => {
    const taskId = await t.addTask(t.leader, 'IN_PROGRESS');
    await move(t.leader, taskId, 'submit');

    expect(t.events.published).toEqual([
      new TaskSubmittedEvent(taskId, t.groupId, 'Viết API đăng nhập', t.leader.id, [
        t.member.id,
        t.member2.id,
      ]),
    ]);
  });

  it('never lets the assignee set Done (AC2)', async () => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');

    const res = await move(t.member, taskId, 'submit');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
    expect(statusOf(taskId)).toBe('IN_REVIEW');
  });

  it.each([
    ['start', 'IN_PROGRESS'],
    ['start', 'IN_REVIEW'],
    ['start', 'DONE'],
    ['submit', 'TODO'],
    ['submit', 'DONE'],
  ] as const)('refuses %s from %s with 409 INVALID_TRANSITION', async (action, status) => {
    const taskId = await t.addTask(t.member, status);

    const res = await move(t.member, taskId, action);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
    expect(statusOf(taskId)).toBe(status);
    expect(t.tasks.logs).toHaveLength(0);
  });

  it('applies a double click only once', async () => {
    const taskId = await t.addTask(t.member);
    const [a, b] = await Promise.all([
      move(t.member, taskId, 'start'),
      move(t.member, taskId, 'start'),
    ]);

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(t.tasks.logs).toHaveLength(1);
  });

  it.each(['leader', 'member2', 'instructor'] as const)(
    'forbids %s, who is not the assignee (AC3)',
    async (who) => {
      const taskId = await t.addTask(t.member);

      const res = await move(t[who], taskId, 'start');
      expect(res.status).toBe(403);
      expect(statusOf(taskId)).toBe('TODO');
    },
  );

  it('forbids a non-assignee to submit (AC3)', async () => {
    const taskId = await t.addTask(t.member, 'IN_PROGRESS');
    expect((await move(t.leader, taskId, 'submit')).status).toBe(403);
  });

  it('hides the Task from a Student outside the Group', async () => {
    const taskId = await t.addTask(t.member);
    expect((await move(t.outsider, taskId, 'start')).status).toBe(404);
  });

  it('answers 404 for an unknown Task', async () => {
    expect((await move(t.member, crypto.randomUUID(), 'start')).status).toBe(404);
  });

  it('requires a session', async () => {
    const taskId = await t.addTask(t.member);
    expect((await move(null, taskId, 'start')).status).toBe(401);
  });

  it('refuses changes in a closed Project', async () => {
    const taskId = await t.addTask(t.member);
    t.groups.projects[0].status = 'CLOSED';

    const res = await move(t.member, taskId, 'start');
    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
  });

  it('includes the status history in the analysis snapshot', async () => {
    const taskId = await t.addTask(t.member);
    await move(t.member, taskId, 'start');

    const [snapshot] = await new TaskQuery(t.tasks).getTasksForAnalysis(t.projectId);
    expect(snapshot.history).toEqual([
      {
        fromStatus: 'TODO',
        toStatus: 'IN_PROGRESS',
        actorId: t.member.id,
        changedAt: NOW,
        reason: null,
      },
    ]);
  });
});
