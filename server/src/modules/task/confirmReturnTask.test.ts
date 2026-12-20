import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { TaskReturnedEvent } from '../../common/event/TaskEvents.js';
import { NOW, buildTaskApp, type Account } from './testing/taskApp.js';

let t: ReturnType<typeof buildTaskApp>;

beforeEach(() => {
  t = buildTaskApp();
});

const confirm = (who: Account | null, taskId: string) => {
  const req = request(t.app).post(`/api/v1/tasks/${taskId}/confirm`);
  return who ? req.set('Cookie', who.cookie) : req;
};
const giveBack = (who: Account, taskId: string, body: object = { reason: 'Thiếu test cho API' }) =>
  request(t.app).post(`/api/v1/tasks/${taskId}/return`).set('Cookie', who.cookie).send(body);
const rowOf = (taskId: string) => t.tasks.rows.find((r) => r.id === taskId)!;

describe('POST /tasks/:taskId/confirm (US-20)', () => {
  it('lets the Leader confirm a Task in review and sets done time (AC1)', async () => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');

    const res = await confirm(t.leader, taskId);

    expect(res.status).toBe(200);
    expect(res.body.task).toMatchObject({ status: 'DONE', doneAt: NOW.toISOString() });
    expect(rowOf(taskId).doneAt).toEqual(NOW);
  });

  it('records who confirmed and when (AC4)', async () => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');
    await confirm(t.leader, taskId);

    expect(t.tasks.logs).toEqual([
      {
        taskId,
        fromStatus: 'IN_REVIEW',
        toStatus: 'DONE',
        actorId: t.leader.id,
        changedAt: NOW,
        reason: null,
      },
    ]);
  });

  it.each(['TODO', 'IN_PROGRESS', 'DONE'] as const)(
    'only confirms a Task in review, not %s (AC1)',
    async (status) => {
      const taskId = await t.addTask(t.member, status);

      const res = await confirm(t.leader, taskId);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVALID_TRANSITION');
      expect(rowOf(taskId).status).toBe(status);
      expect(t.tasks.logs).toHaveLength(0);
    },
  );

  it("lets another member confirm the Leader's own Task (AC3)", async () => {
    const taskId = await t.addTask(t.leader, 'IN_REVIEW');

    const res = await confirm(t.member2, taskId);
    expect(res.status).toBe(200);
    expect(res.body.task.status).toBe('DONE');
    expect(t.tasks.logs[0].actorId).toBe(t.member2.id);
  });

  it('never lets the Leader confirm their own Task (AC3, BR-10)', async () => {
    const taskId = await t.addTask(t.leader, 'IN_REVIEW');
    expect((await confirm(t.leader, taskId)).status).toBe(403);
    expect(rowOf(taskId).status).toBe('IN_REVIEW');
  });

  it('never lets the assignee confirm their own Task', async () => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');
    expect((await confirm(t.member, taskId)).status).toBe(403);
  });

  it('forbids a member who is not the Leader when the assignee is not the Leader', async () => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');
    expect((await confirm(t.member2, taskId)).status).toBe(403);
  });

  it('forbids the Instructor', async () => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');
    expect((await confirm(t.instructor, taskId)).status).toBe(403);
  });

  it('hides the Task from a Student outside the Group, and requires a session', async () => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');
    expect((await confirm(t.outsider, taskId)).status).toBe(404);
    expect((await confirm(null, taskId)).status).toBe(401);
  });

  it('applies a double click only once', async () => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');
    const [a, b] = await Promise.all([confirm(t.leader, taskId), confirm(t.leader, taskId)]);

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(t.tasks.logs).toHaveLength(1);
  });
});

describe('POST /tasks/:taskId/return (US-20)', () => {
  it('returns the Task to In Progress with the reason and notifies the assignee (AC2)', async () => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');

    const res = await giveBack(t.leader, taskId, { reason: '  Thiếu test cho API  ' });

    expect(res.status).toBe(200);
    expect(res.body.task).toMatchObject({ status: 'IN_PROGRESS', doneAt: null });
    expect(t.tasks.logs).toEqual([
      {
        taskId,
        fromStatus: 'IN_REVIEW',
        toStatus: 'IN_PROGRESS',
        actorId: t.leader.id,
        changedAt: NOW,
        reason: 'Thiếu test cho API',
      },
    ]);
    expect(t.events.published).toEqual([
      new TaskReturnedEvent(
        taskId,
        t.groupId,
        'Viết API đăng nhập',
        t.member.id,
        'Thiếu test cho API',
      ),
    ]);
  });

  it.each([
    ['missing', {}],
    ['shorter than 5 characters', { reason: 'abcd' }],
    ['only spaces', { reason: '        ' }],
    ['longer than 500 characters', { reason: 'x'.repeat(501) }],
    ['not text', { reason: 42 }],
  ])('requires a reason: rejects one that is %s (AC2)', async (_case, body) => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');

    const res = await giveBack(t.leader, taskId, body);
    expect(res.status).toBe(400);
    expect(rowOf(taskId).status).toBe('IN_REVIEW');
    expect(t.events.published).toHaveLength(0);
  });

  it('accepts a reason of exactly 5 and 500 characters', async () => {
    const first = await t.addTask(t.member, 'IN_REVIEW');
    const second = await t.addTask(t.member, 'IN_REVIEW');
    expect((await giveBack(t.leader, first, { reason: 'abcde' })).status).toBe(200);
    expect((await giveBack(t.leader, second, { reason: 'x'.repeat(500) })).status).toBe(200);
  });

  it("lets another member return the Leader's own Task, never the Leader (AC3)", async () => {
    const taskId = await t.addTask(t.leader, 'IN_REVIEW');
    expect((await giveBack(t.leader, taskId)).status).toBe(403);
    expect((await giveBack(t.member, taskId)).status).toBe(200);
  });

  it('forbids the assignee, another member and the Instructor', async () => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');
    expect((await giveBack(t.member, taskId)).status).toBe(403);
    expect((await giveBack(t.member2, taskId)).status).toBe(403);
    expect((await giveBack(t.instructor, taskId)).status).toBe(403);
  });

  it.each(['TODO', 'IN_PROGRESS', 'DONE'] as const)(
    'refuses to return a Task in %s',
    async (status) => {
      const taskId = await t.addTask(t.member, status);
      const res = await giveBack(t.leader, taskId);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVALID_TRANSITION');
    },
  );

  it('lets the assignee submit again after a return, then the Leader confirms', async () => {
    const taskId = await t.addTask(t.member, 'IN_REVIEW');
    await giveBack(t.leader, taskId);
    const resubmit = await request(t.app)
      .post(`/api/v1/tasks/${taskId}/submit`)
      .set('Cookie', t.member.cookie);
    expect(resubmit.body.task.status).toBe('IN_REVIEW');

    expect((await confirm(t.leader, taskId)).body.task.status).toBe('DONE');
    expect(t.tasks.logs.map((l) => `${l.fromStatus}>${l.toStatus}`)).toEqual([
      'IN_REVIEW>IN_PROGRESS',
      'IN_PROGRESS>IN_REVIEW',
      'IN_REVIEW>DONE',
    ]);
  });
});
