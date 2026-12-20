import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { TaskAssignedEvent } from '../../common/event/TaskEvents.js';
import { TaskQuery } from './service/TaskQuery.js';
import { buildTaskApp } from './testing/taskApp.js';

let t: ReturnType<typeof buildTaskApp>;

beforeEach(() => {
  t = buildTaskApp();
});

const url = () => `/api/v1/groups/${t.groupId}/tasks`;
const draft = (overrides: Record<string, unknown> = {}) => ({
  title: 'Thiết kế màn hình đăng nhập',
  description: 'Theo Design System',
  deadline: '2026-10-15T23:59:59+07:00',
  complexityPoints: 3,
  assigneeMemberId: t.member.memberId,
  ...overrides,
});
const create = (cookie: string, body: object = draft()) =>
  request(t.app).post(url()).set('Cookie', cookie).send(body);

describe('POST /groups/:groupId/tasks (US-15)', () => {
  it('creates the Task in To Do and notifies the assignee (AC1)', async () => {
    const res = await create(t.leader.cookie);

    expect(res.status).toBe(201);
    expect(res.body.task).toMatchObject({
      groupId: t.groupId,
      title: 'Thiết kế màn hình đăng nhập',
      description: 'Theo Design System',
      deadline: '2026-10-15T16:59:59.000Z',
      complexityPoints: 3,
      status: 'TODO',
      doneAt: null,
      assignee: { memberId: t.member.memberId, userId: t.member.id, name: 'Mai Member' },
    });
    expect(t.tasks.rows).toHaveLength(1);
    expect(t.events.published).toEqual([
      new TaskAssignedEvent(
        res.body.task.id,
        t.groupId,
        res.body.task.title,
        t.member.id,
        t.leader.id,
      ),
    ]);
  });

  it('lets the Leader assign a Task to themselves', async () => {
    const res = await create(t.leader.cookie, draft({ assigneeMemberId: t.leader.memberId }));
    expect(res.status).toBe(201);
  });

  it.each([1, 2, 3, 5])('accepts %i Complexity Points (AC2)', async (complexityPoints) => {
    expect((await create(t.leader.cookie, draft({ complexityPoints }))).status).toBe(201);
  });

  it.each([0, 4, 6, 8, 2.5])('refuses %s Complexity Points (AC2)', async (complexityPoints) => {
    const res = await create(t.leader.cookie, draft({ complexityPoints }));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(t.tasks.rows).toHaveLength(0);
  });

  it('refuses an assignee who is not a member of the Group (AC3)', async () => {
    const res = await create(t.leader.cookie, draft({ assigneeMemberId: t.outsider.memberId }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields[0].path).toEqual(['assigneeMemberId']);
    expect(t.tasks.rows).toHaveLength(0);
    expect(t.events.published).toHaveLength(0);
  });

  it('refuses an assignee who has left the Group (AC3, BR-09)', async () => {
    t.groups.members.find((m) => m.userId === t.member.id)!.active = false;
    const res = await create(t.leader.cookie);
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields[0].path).toEqual(['assigneeMemberId']);
  });

  it.each(['2026-08-31T23:59:59+07:00', '2027-01-01T00:00:00+07:00'])(
    'refuses a deadline outside the Project period: %s (AC3)',
    async (deadline) => {
      const res = await create(t.leader.cookie, draft({ deadline }));
      expect(res.status).toBe(400);
      expect(res.body.error.details.fields[0].path).toEqual(['deadline']);
      expect(t.tasks.rows).toHaveLength(0);
    },
  );

  it.each(['2026-09-01T00:00:00+07:00', '2026-12-31T23:59:59+07:00'])(
    'accepts a deadline on the first or last day of the Project: %s',
    async (deadline) => {
      expect((await create(t.leader.cookie, draft({ deadline }))).status).toBe(201);
    },
  );

  it('forbids a member who is not the Group Leader (AC4)', async () => {
    const res = await create(t.member.cookie);
    expect(res.status).toBe(403);
    expect(t.tasks.rows).toHaveLength(0);
  });

  it('forbids the Instructor', async () => {
    expect((await create(t.instructor.cookie)).status).toBe(403);
  });

  it('hides the Group from a Student outside it', async () => {
    expect((await create(t.outsider.cookie)).status).toBe(404);
  });

  it('requires a session', async () => {
    expect((await request(t.app).post(url()).send(draft())).status).toBe(401);
  });

  it('refuses a Task in a closed Project', async () => {
    t.groups.projects[0].status = 'CLOSED';
    const res = await create(t.leader.cookie);
    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
  });

  it.each([
    ['a title shorter than 3 characters', { title: 'ab' }],
    ['a title longer than 200 characters', { title: 'x'.repeat(201) }],
    ['a description longer than 5000 characters', { description: 'x'.repeat(5001) }],
    ['a deadline that is not a date-time', { deadline: '15/10/2026' }],
    ['an assignee id that is not a UUID', { assigneeMemberId: 'member-1' }],
    ['an unknown field', { status: 'DONE' }],
  ])('rejects %s', async (_case, overrides) => {
    expect((await create(t.leader.cookie, draft(overrides))).status).toBe(400);
  });
});

describe('ITaskQuery.getTasksForAnalysis', () => {
  it('returns the Tasks of the Project with their assignee and status history', async () => {
    await create(t.leader.cookie);

    const snapshots = await new TaskQuery(t.tasks).getTasksForAnalysis(t.projectId);

    expect(snapshots).toEqual([
      expect.objectContaining({
        groupId: t.groupId,
        assigneeUserId: t.member.id,
        complexityPoints: 3,
        status: 'TODO',
        doneAt: null,
        history: [],
      }),
    ]);
    expect(await new TaskQuery(t.tasks).getTasksForAnalysis('other-project')).toEqual([]);
  });
});

describe('ITaskQuery.getMemberTasks', () => {
  it('returns only the Tasks assigned to that member, with their titles', async () => {
    await create(t.leader.cookie);
    await create(
      t.leader.cookie,
      draft({ title: 'Viết API', assigneeMemberId: t.leader.memberId }),
    );

    const tasks = await new TaskQuery(t.tasks).getMemberTasks(t.groupId, t.member.memberId);

    expect(tasks).toEqual([
      {
        id: expect.any(String),
        title: 'Thiết kế màn hình đăng nhập',
        complexityPoints: 3,
        deadline: new Date('2026-10-15T16:59:59.000Z'),
        status: 'TODO',
        doneAt: null,
      },
    ]);
  });
});
