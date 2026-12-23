import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  InvalidSuggestionException,
  LLMUnavailableException,
} from '../../subsystem/llm/ILLMService.js';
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

  it.each([
    [new LLMUnavailableException('slow', {}, 'TIMEOUT'), 'quá lâu'],
    [new LLMUnavailableException('HTTP 429', {}, 'QUOTA'), 'hết lượt'],
    [new LLMUnavailableException('down'), 'Không kết nối được'],
    [new InvalidSuggestionException('not JSON'), 'mô tả Task rõ hơn'],
    [new Error('bug'), 'Không kết nối được'],
  ])('answers suggestion null with the cause when the LLM fails: %s', async (error, cause) => {
    const t = buildTaskApp({
      suggestPoints: async () => {
        throw error;
      },
    });
    const res = await suggest(t, t.leader.cookie, { title: 'Đăng nhập' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      suggestion: null,
      message: expect.stringContaining(cause),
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
