import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { TaskReassignedEvent } from './domain/TaskEvents.js';
import { TaskQuery } from './service/TaskQuery.js';
import { NOW, buildTaskApp, type Account } from './testing/taskApp.js';

let t: ReturnType<typeof buildTaskApp>;
let taskId: string;

beforeEach(async () => {
  t = buildTaskApp();
  taskId = await t.addTask(t.member);
});

const edit = (who: Account | null, body: object, id = taskId) => {
  const req = request(t.app).patch(`/api/v1/tasks/${id}`).send(body);
  return who ? req.set('Cookie', who.cookie) : req;
};
const detail = (who: Account, id = taskId) =>
  request(t.app).get(`/api/v1/tasks/${id}`).set('Cookie', who.cookie);
const rowOf = () => t.tasks.rows.find((r) => r.id === taskId)!;

describe('PATCH /tasks/:taskId (US-16)', () => {
  it('edits title, description, deadline, Complexity Points and assignee (AC1)', async () => {
    const res = await edit(t.leader, {
      title: 'Viết API đăng ký',
      description: 'Thêm kiểm tra email',
      deadline: '2026-11-20T23:59:59+07:00',
      complexityPoints: 5,
      assigneeMemberId: t.member2.memberId,
    });

    expect(res.status).toBe(200);
    expect(res.body.task).toMatchObject({
      title: 'Viết API đăng ký',
      description: 'Thêm kiểm tra email',
      deadline: '2026-11-20T16:59:59.000Z',
      complexityPoints: 5,
      status: 'TODO',
      assignee: { memberId: t.member2.memberId, userId: t.member2.id, name: 'Nam Member' },
    });
  });

  it('accepts a single field and clears the description with null', async () => {
    rowOf().description = 'Cũ';
    const res = await edit(t.leader, { description: null });
    expect(res.status).toBe(200);
    expect(res.body.task.description).toBeNull();
    expect(res.body.task.title).toBe('Viết API đăng nhập');
  });

  it('notifies both the previous and the new assignee (AC2)', async () => {
    await edit(t.leader, { assigneeMemberId: t.member2.memberId });

    expect(t.events.published).toEqual([
      new TaskReassignedEvent(taskId, t.groupId, 'Viết API đăng nhập', t.member.id, t.member2.id),
    ]);
  });

  it('does not notify anyone when the assignee stays the same', async () => {
    await edit(t.leader, { title: 'Tên mới', assigneeMemberId: t.member.memberId });
    expect(t.events.published).toEqual([]);
  });

  it('records each edit in the Task history (AC3)', async () => {
    await edit(t.leader, {
      title: 'Viết API đăng ký',
      description: 'Mới',
      deadline: '2026-11-20T23:59:59+07:00',
      complexityPoints: 5,
      assigneeMemberId: t.member2.memberId,
    });

    const res = await detail(t.member);
    expect(res.status).toBe(200);
    expect(res.body.history).toEqual([
      {
        kind: 'EDIT',
        actorId: t.leader.id,
        actorName: 'Lê Leader',
        changedAt: NOW.toISOString(),
        changes: [
          { field: 'title', from: 'Viết API đăng nhập', to: 'Viết API đăng ký' },
          { field: 'description' },
          {
            field: 'deadline',
            from: '2026-10-15T16:59:59.000Z',
            to: '2026-11-20T16:59:59.000Z',
          },
          { field: 'complexityPoints', from: 3, to: 5 },
          { field: 'assignee', from: 'Mai Member', to: 'Nam Member' },
        ],
      },
    ]);
  });

  it('keeps status changes and edits in one history, in order', async () => {
    await request(t.app).post(`/api/v1/tasks/${taskId}/start`).set('Cookie', t.member.cookie);
    await edit(t.leader, { complexityPoints: 2 });

    const { body } = await detail(t.instructor);
    expect(body.history.map((h: { kind: string }) => h.kind)).toEqual(['STATUS', 'EDIT']);
    expect(body.history[0]).toMatchObject({
      fromStatus: 'TODO',
      toStatus: 'IN_PROGRESS',
      actorName: 'Mai Member',
    });
  });

  it('writes no history when nothing changes', async () => {
    const res = await edit(t.leader, { title: 'Viết API đăng nhập', complexityPoints: 3 });
    expect(res.status).toBe(200);
    expect(t.tasks.logs).toHaveLength(0);
  });

  it('keeps edits out of the status history the analysis reads', async () => {
    await edit(t.leader, { complexityPoints: 5 });

    const [snapshot] = await new TaskQuery(t.tasks).getTasksForAnalysis(t.projectId);
    expect(snapshot).toMatchObject({ complexityPoints: 5, history: [] });
  });

  it('refuses to edit a Done Task (BR-11)', async () => {
    rowOf().status = 'DONE';
    const res = await edit(t.leader, { title: 'Tên mới' });
    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('TASK_DONE');
    expect(rowOf().title).toBe('Viết API đăng nhập');
    expect(t.events.published).toEqual([]);
    expect(t.tasks.logs).toHaveLength(0);
  });

  it.each([
    ['Complexity Points outside 1, 2, 3, 5', { complexityPoints: 4 }, 'complexityPoints'],
    ['a deadline outside the Project', { deadline: '2027-01-01T00:00:00+07:00' }, 'deadline'],
    [
      'an assignee outside the Group',
      { assigneeMemberId: crypto.randomUUID() },
      'assigneeMemberId',
    ],
  ])('refuses %s (BR-09)', async (_case, body, field) => {
    const res = await edit(t.leader, body);
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields[0].path).toEqual([field]);
    expect(t.tasks.logs).toHaveLength(0);
    expect(t.events.published).toEqual([]);
  });

  it.each([
    ['an empty body', {}],
    ['a title shorter than 3 characters', { title: 'ab' }],
    ['a status change', { status: 'DONE' }],
  ])('rejects %s', async (_case, body) => {
    expect((await edit(t.leader, body)).status).toBe(400);
    expect(t.tasks.logs).toHaveLength(0);
    expect(t.events.published).toEqual([]);
  });

  it.each(['member', 'member2', 'instructor'] as const)('forbids %s (Leader only)', async (who) => {
    const res = await edit(t[who], { title: 'Tên mới' });
    expect(res.status).toBe(403);
    expect(rowOf().title).toBe('Viết API đăng nhập');
    expect(t.tasks.logs).toHaveLength(0);
    expect(t.events.published).toEqual([]);
  });

  it('hides the Task from a Student outside the Group, and requires a session', async () => {
    expect((await edit(t.outsider, { title: 'Tên mới' })).status).toBe(404);
    expect((await edit(null, { title: 'Tên mới' })).status).toBe(401);
  });

  it('refuses edits in a closed Project', async () => {
    t.groups.projects[0].status = 'CLOSED';
    const res = await edit(t.leader, { title: 'Tên mới' });
    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
  });
});

describe('GET /tasks/:taskId', () => {
  it('shows the Task and its history to members and the Instructor', async () => {
    for (const who of [t.leader, t.member2, t.instructor]) {
      const res = await detail(who);
      expect(res.status).toBe(200);
      expect(res.body.task.id).toBe(taskId);
      expect(res.body.history).toEqual([]);
    }
  });

  it('hides the Task from a Student outside the Group', async () => {
    expect((await detail(t.outsider)).status).toBe(404);
    expect((await detail(t.leader, crypto.randomUUID())).status).toBe(404);
  });
});
