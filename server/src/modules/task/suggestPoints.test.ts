import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { LLMUnavailableException } from '../../subsystem/llm/ILLMService.js';
import { buildTaskApp } from './testing/taskApp.js';

const suggest = (t: ReturnType<typeof buildTaskApp>, cookie: string, body: object) =>
  request(t.app)
    .post(`/api/v1/groups/${t.groupId}/tasks/suggest-points`)
    .set('Cookie', cookie)
    .send(body);

describe('POST /groups/:groupId/tasks/suggest-points (US-45)', () => {
  it('returns a suggestion and stores nothing', async () => {
    const t = buildTaskApp();
    const res = await suggest(t, t.leader.cookie, { title: 'Đăng nhập', description: 'Form' });

    expect(res.status).toBe(200);
    expect(res.body.suggestion).toMatchObject({ points: 1, overFive: false, splitParts: [] });
    expect(t.tasks.rows).toHaveLength(0);
  });

  it('suggests splitting when the work is over 5', async () => {
    const t = buildTaskApp();
    const res = await suggest(t, t.leader.cookie, {
      title: 'Hệ thống',
      description: 'x'.repeat(700),
    });

    expect(res.body.suggestion).toMatchObject({ points: null, overFive: true });
    expect(res.body.suggestion.splitParts.length).toBeGreaterThan(1);
  });

  it('answers suggestion null when the LLM fails', async () => {
    const t = buildTaskApp({
      suggestPoints: async () => {
        throw new LLMUnavailableException('down');
      },
    });
    const res = await suggest(t, t.leader.cookie, { title: 'Đăng nhập' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      suggestion: null,
      message: 'Không thể gợi ý lúc này, vui lòng tự chọn điểm.',
    });
  });

  it('400 without a title', async () => {
    const t = buildTaskApp();
    expect((await suggest(t, t.leader.cookie, { title: '  ' })).status).toBe(400);
  });

  it('403 for a member who is not the Leader', async () => {
    const t = buildTaskApp();
    expect((await suggest(t, t.member.cookie, { title: 'A' })).status).toBe(403);
  });

  it('404 for someone outside the Group', async () => {
    const t = buildTaskApp();
    expect((await suggest(t, t.outsider.cookie, { title: 'A' })).status).toBe(404);
  });

  it('404 when the feature is off', async () => {
    const t = buildTaskApp(null);
    expect((await suggest(t, t.leader.cookie, { title: 'A' })).status).toBe(404);
  });

  it('429 after 10 calls in a minute', async () => {
    const t = buildTaskApp();
    for (let i = 0; i < 10; i++) {
      expect((await suggest(t, t.leader.cookie, { title: 'A' })).status).toBe(200);
    }
    const res = await suggest(t, t.leader.cookie, { title: 'A' });
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});
