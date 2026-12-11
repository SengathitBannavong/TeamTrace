import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildTaskApp } from './testing/taskApp.js';

let t: ReturnType<typeof buildTaskApp>;

beforeEach(async () => {
  t = buildTaskApp();
  await t.tasks.create({
    groupId: t.groupId,
    title: 'Viết API đăng nhập',
    description: null,
    deadline: new Date('2026-10-15T16:59:59Z'),
    complexityPoints: 5,
    assigneeMemberId: t.member.memberId,
  });
  await t.tasks.create({
    groupId: 'another-group',
    title: 'Task của nhóm khác',
    description: null,
    deadline: new Date('2026-10-15T16:59:59Z'),
    complexityPoints: 1,
    assigneeMemberId: t.member.memberId,
  });
});

const board = (cookie?: string) => {
  const req = request(t.app).get(`/api/v1/groups/${t.groupId}/tasks`);
  return cookie ? req.set('Cookie', cookie) : req;
};

describe('GET /groups/:groupId/tasks (US-18)', () => {
  it('shows every Task of the Group with title, assignee, deadline and points (AC1, AC2)', async () => {
    const res = await board(t.member2.cookie);

    expect(res.status).toBe(200);
    expect(res.body.tasks).toEqual([
      expect.objectContaining({
        title: 'Viết API đăng nhập',
        status: 'TODO',
        deadline: '2026-10-15T16:59:59.000Z',
        complexityPoints: 5,
        assignee: { memberId: t.member.memberId, userId: t.member.id, name: 'Mai Member' },
      }),
    ]);
  });

  it("tells the viewer their role and member id, and lists the Group's active members", async () => {
    const res = await board(t.leader.cookie);

    expect(res.body.viewer).toEqual({ role: 'LEADER', memberId: t.leader.memberId });
    expect(res.body.members.map((m: { name: string }) => m.name)).toEqual([
      'Lê Leader',
      'Mai Member',
      'Nam Member',
    ]);
  });

  it('lets an Instructor of the Project read the board', async () => {
    const res = await board(t.instructor.cookie);

    expect(res.status).toBe(200);
    expect(res.body.viewer).toEqual({ role: 'INSTRUCTOR', memberId: null });
    expect(res.body.tasks).toHaveLength(1);
  });

  it('hides the Group from a Student outside it', async () => {
    expect((await board(t.outsider.cookie)).status).toBe(404);
  });

  it('hides the Group from a member who has left', async () => {
    t.groups.members.find((m) => m.userId === t.member2.id)!.active = false;
    expect((await board(t.member2.cookie)).status).toBe(404);
  });

  it('requires a session', async () => {
    expect((await board()).status).toBe(401);
  });

  it('rejects a Group id that is not a UUID', async () => {
    const res = await request(t.app).get('/api/v1/groups/abc/tasks').set('Cookie', t.leader.cookie);
    expect(res.status).toBe(400);
  });

  it('still shows the board of a closed Project (read-only, BR-27)', async () => {
    t.groups.projects[0].status = 'CLOSED';
    expect((await board(t.member.cookie)).status).toBe(200);
  });
});
