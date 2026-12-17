import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskCommentCreatedEvent } from '../../common/event/TaskCommentCreatedEvent.js';
import { buildTaskApp } from './testing/taskApp.js';

let t: ReturnType<typeof buildTaskApp>;
let taskId: string;

beforeEach(async () => {
  t = buildTaskApp();
  taskId = await t.addTask(t.member);
});

const url = () => `/api/v1/tasks/${taskId}/comments`;
const post = (cookie: string, body: object) =>
  request(t.app).post(url()).set('Cookie', cookie).send(body);

describe('Task comments (US-21)', () => {
  it('creates a comment with multiple links and returns its author and timestamp', async () => {
    const res = await post(t.member2.cookie, {
      content: 'Please review these references.',
      links: ['https://example.com/one', 'http://example.com/two'],
    });

    expect(res.status).toBe(201);
    expect(res.body.comment).toMatchObject({
      taskId,
      authorId: t.member2.id,
      authorName: 'Nam Member',
      content: 'Please review these references.',
      links: ['https://example.com/one', 'http://example.com/two'],
    });
    expect(res.body.comment.createdAt).toEqual(expect.any(String));

    const refreshed = await request(t.app).get(url()).set('Cookie', t.member.cookie);
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.comments).toEqual([res.body.comment]);
  });

  it('lists comments in chronological order', async () => {
    const first = await post(t.member.cookie, { content: 'First' });
    await post(t.member2.cookie, { content: 'Second' });
    const res = await request(t.app).get(url()).set('Cookie', t.leader.cookie);

    expect(res.body.comments.map((comment: { content: string }) => comment.content)).toEqual([
      'First',
      'Second',
    ]);
    expect(new Date(res.body.comments[0].createdAt).getTime()).toBeLessThanOrEqual(
      new Date(res.body.comments[1].createdAt).getTime(),
    );
    expect(first.body.comment.authorName).toBe('Mai Member');
  });

  it('allows the Group Leader to comment', async () => {
    expect((await post(t.leader.cookie, { content: 'Leader note' })).status).toBe(201);
  });

  it('requires an authenticated active Group member to create comments', async () => {
    expect((await request(t.app).post(url()).send({ content: 'No session' })).status).toBe(401);
    expect((await post(t.outsider.cookie, { content: 'Outside' })).status).toBe(404);
    expect((await post(t.instructor.cookie, { content: 'Instructor' })).status).toBe(403);

    t.groups.members.find((member) => member.userId === t.member2.id)!.active = false;
    expect((await post(t.member2.cookie, { content: 'Left group' })).status).toBe(404);
  });

  it('does not let a member comment on another Group’s Task', async () => {
    const otherGroupId = crypto.randomUUID();
    t.groups.groups.push({ id: otherGroupId, projectId: t.projectId, name: 'Other Group' });
    const otherTaskId = await t.tasks.create({
      groupId: otherGroupId,
      title: 'Other Group Task',
      description: null,
      deadline: new Date('2026-10-15T16:59:59Z'),
      complexityPoints: 1,
      assigneeMemberId: t.member.memberId,
    });

    const res = await request(t.app)
      .post(`/api/v1/tasks/${otherTaskId.id}/comments`)
      .set('Cookie', t.member.cookie)
      .send({ content: 'Not my Group' });
    expect(res.status).toBe(404);
  });

  it.each([
    ['empty content', { content: '   ' }],
    ['missing content', {}],
    ['malformed link', { content: 'Link', links: ['not a URL'] }],
    ['javascript link', { content: 'Unsafe', links: ['javascript:alert(1)'] }],
    ['data link', { content: 'Unsafe', links: ['data:text/html,hello'] }],
    ['non-web scheme', { content: 'Unsafe', links: ['ftp://example.com/file'] }],
    ['oversized link', { content: 'Too long', links: [`https://example.com/${'x'.repeat(2048)}`] }],
  ])('rejects %s', async (_label, body) => {
    const res = await post(t.member.cookie, body);
    expect(res.status).toBe(400);
    expect(t.tasks.comments).toHaveLength(0);
  });

  it('notifies the assignee and Group Leader, but not the commenter', async () => {
    const res = await post(t.member2.cookie, { content: 'Please check the revised design.' });

    expect(res.status).toBe(201);
    const event = t.events.published.at(-1);
    expect(event).toBeInstanceOf(TaskCommentCreatedEvent);
    expect(event).toMatchObject({
      taskId,
      groupId: t.groupId,
      authorUserId: t.member2.id,
      authorName: 'Nam Member',
      taskTitle: 'Viết API đăng nhập',
      preview: 'Please check the revised design.',
      recipientUserIds: [t.member.id, t.leader.id],
    });
    expect((event as TaskCommentCreatedEvent).recipientUserIds).not.toContain(t.member2.id);
  });

  it('deduplicates recipients when the assignee is also the Group Leader', async () => {
    taskId = await t.addTask(t.leader);
    const res = await post(t.member.cookie, { content: 'A single notification' });

    expect(res.status).toBe(201);
    expect((t.events.published.at(-1) as TaskCommentCreatedEvent).recipientUserIds).toEqual([
      t.leader.id,
    ]);
  });

  it('does not notify the commenter when they are the assignee', async () => {
    const res = await post(t.member.cookie, { content: 'My task update' });

    expect(res.status).toBe(201);
    expect((t.events.published.at(-1) as TaskCommentCreatedEvent).recipientUserIds).toEqual([
      t.leader.id,
    ]);
  });

  it('keeps a saved comment successful when notification delivery fails', async () => {
    t.events.subscribeAsync<TaskCommentCreatedEvent>('task.comment.created', async () => {
      throw new Error('Notification store unavailable');
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await post(t.member2.cookie, { content: 'Saved despite notification error' });
      expect(res.status).toBe(201);
      expect(t.tasks.comments).toHaveLength(1);
      expect(consoleError).toHaveBeenCalledOnce();
    } finally {
      consoleError.mockRestore();
    }

    const list = await request(t.app).get(url()).set('Cookie', t.member.cookie);
    expect(list.body.comments).toHaveLength(1);
  });

  it('rejects comments in a closed Project', async () => {
    t.groups.projects[0].status = 'CLOSED';
    const res = await post(t.member.cookie, { content: 'Read only' });
    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
  });
});
