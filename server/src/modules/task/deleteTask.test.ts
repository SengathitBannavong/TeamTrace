import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { TaskQuery } from './service/TaskQuery.js';
import { buildTaskApp, type Account } from './testing/taskApp.js';

let t: ReturnType<typeof buildTaskApp>;

beforeEach(() => {
  t = buildTaskApp();
});

const remove = (who: Account | null, taskId: string) => {
  const req = request(t.app).delete(`/api/v1/tasks/${taskId}`);
  return who ? req.set('Cookie', who.cookie) : req;
};
const exists = (taskId: string) => t.tasks.rows.some((r) => r.id === taskId);

describe('DELETE /tasks/:taskId (US-17)', () => {
  it.each(['TODO', 'IN_PROGRESS', 'IN_REVIEW'] as const)(
    'lets the Leader delete a Task in %s (AC1)',
    async (status) => {
      const taskId = await t.addTask(t.member, status);

      const res = await remove(t.leader, taskId);
      expect(res.status).toBe(204);
      expect(exists(taskId)).toBe(false);
    },
  );

  it('refuses to delete a Done Task (AC1, BR-11)', async () => {
    const taskId = await t.addTask(t.member, 'DONE');

    const res = await remove(t.leader, taskId);
    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('TASK_DONE');
    expect(exists(taskId)).toBe(true);
  });

  it('keeps a deleted Task out of the analysis (AC3)', async () => {
    const kept = await t.addTask(t.member, 'DONE');
    const deleted = await t.addTask(t.member, 'IN_PROGRESS');
    await request(t.app).post(`/api/v1/tasks/${deleted}/submit`).set('Cookie', t.member.cookie);

    await remove(t.leader, deleted);

    const snapshots = await new TaskQuery(t.tasks).getTasksForAnalysis(t.projectId);
    expect(snapshots.map((s) => s.id)).toEqual([kept]);
    expect(t.tasks.logs.some((l) => l.taskId === deleted)).toBe(false);
  });

  it('removes the Task from the board', async () => {
    const taskId = await t.addTask(t.member);
    await remove(t.leader, taskId);

    const res = await request(t.app)
      .get(`/api/v1/groups/${t.groupId}/tasks`)
      .set('Cookie', t.member.cookie);
    expect(res.body.tasks).toEqual([]);
  });

  it.each(['member', 'member2', 'instructor'] as const)('forbids %s (Leader only)', async (who) => {
    const taskId = await t.addTask(t.member);
    expect((await remove(t[who], taskId)).status).toBe(403);
    expect(exists(taskId)).toBe(true);
  });

  it('hides the Task from a Student outside the Group, and requires a session', async () => {
    const taskId = await t.addTask(t.member);
    expect((await remove(t.outsider, taskId)).status).toBe(404);
    expect((await remove(null, taskId)).status).toBe(401);
    expect(exists(taskId)).toBe(true);
  });

  it('answers 404 for a Task already deleted', async () => {
    const taskId = await t.addTask(t.member);
    await remove(t.leader, taskId);
    expect((await remove(t.leader, taskId)).status).toBe(404);
  });

  it('refuses to delete in a closed Project', async () => {
    const taskId = await t.addTask(t.member);
    t.groups.projects[0].status = 'CLOSED';

    const res = await remove(t.leader, taskId);
    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
  });
});
