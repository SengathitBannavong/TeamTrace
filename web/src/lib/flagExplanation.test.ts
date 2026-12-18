import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import type { FlagEvent } from '@/api/flags';
import {
  canAnswer,
  explanationErrors,
  requestMessage,
  submitErrorMessage,
} from './flagExplanation';

const event = (over: Partial<FlagEvent>): FlagEvent => ({
  fromStatus: 'OPEN',
  toStatus: 'AWAITING_EXPLANATION',
  actorName: 'Cô Lan',
  reason: 'Hãy giải thích vì sao không có commit',
  contributionScore: null,
  occurredAt: '2026-12-18T10:00:00Z',
  ...over,
});

describe('canAnswer', () => {
  it('accepts an answer only while an explanation is requested', () => {
    expect(canAnswer('AWAITING_EXPLANATION')).toBe(true);
    for (const s of ['OPEN', 'CONFIRMED', 'REJECTED', 'AUTO_CLOSED'] as const) {
      expect(canAnswer(s)).toBe(false);
    }
  });
});

describe('explanationErrors', () => {
  it('requires content of at most 2000 characters', () => {
    expect(explanationErrors('   ', '').content).toBeTruthy();
    expect(explanationErrors('x'.repeat(2001), '').content).toMatch(/2000/);
    expect(explanationErrors('Em bị ốm tuần 6', '')).toEqual({});
  });

  it('accepts no link or an https link, and refuses anything else', () => {
    expect(explanationErrors('ok', 'https://drive.google.com/file/1')).toEqual({});
    expect(explanationErrors('ok', 'http://example.com').link).toMatch(/https/);
    expect(explanationErrors('ok', 'not a url').link).toMatch(/https/);
    expect(explanationErrors('ok', `https://e.com/${'a'.repeat(500)}`).link).toMatch(/500/);
  });
});

describe('requestMessage', () => {
  it('returns the latest request from the Instructor', () => {
    const events = [
      event({ fromStatus: null, toStatus: 'OPEN', reason: null, actorName: null }),
      event({ reason: 'Lần một' }),
      event({ fromStatus: 'AWAITING_EXPLANATION', toStatus: 'REJECTED', reason: 'Bác bỏ' }),
      event({ reason: 'Lần hai' }),
    ];
    expect(requestMessage(events)).toBe('Lần hai');
    expect(requestMessage([])).toBeNull();
  });
});

describe('submitErrorMessage', () => {
  it('explains a flag the Instructor already decided', () => {
    expect(submitErrorMessage(new ApiError(409, 'INVALID_TRANSITION', 'x'))).toMatch(
      /đã quyết định/,
    );
    expect(
      submitErrorMessage(new ApiError(409, 'CONFLICT', 'x', { reason: 'PROJECT_CLOSED' })),
    ).toMatch(/đã đóng/);
  });
});
