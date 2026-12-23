import { describe, expect, it } from 'vitest';
import type { PeerReviewRound } from '@/api/peerReview';
import {
  deadlineInDays,
  completeRatings,
  isRoundOpen,
  localInputToIso,
  validateAll,
  validateRating,
} from './peerReview';

const round = (over: Partial<PeerReviewRound>): PeerReviewRound => ({
  id: 'r',
  projectId: 'p',
  openedAt: '2026-01-01T00:00:00.000Z',
  closesAt: '2026-06-01T00:00:00.000Z',
  closedAt: null,
  ...over,
});

describe('isRoundOpen', () => {
  const now = new Date('2026-03-01T00:00:00.000Z');
  it('is open before closesAt and not closed', () => {
    expect(isRoundOpen(round({}), now)).toBe(true);
  });
  it('is not open after closesAt or once closed', () => {
    expect(isRoundOpen(round({ closesAt: '2026-02-01T00:00:00.000Z' }), now)).toBe(false);
    expect(isRoundOpen(round({ closedAt: '2026-02-01T00:00:00.000Z' }), now)).toBe(false);
  });
});

describe('validateRating', () => {
  it('requires a score from 1 to 5', () => {
    expect(validateRating(undefined)).not.toBeNull();
    expect(validateRating({ score: null, comment: 'ok' })).not.toBeNull();
    expect(validateRating({ score: 0, comment: 'ok' })).not.toBeNull();
    expect(validateRating({ score: 6, comment: 'ok' })).not.toBeNull();
    expect(validateRating({ score: 2.5, comment: 'ok' })).not.toBeNull();
    expect(validateRating({ score: 5, comment: 'ok' })).toBeNull();
  });
  it('requires a trimmed comment of 1 to 1000 characters', () => {
    expect(validateRating({ score: 3, comment: '   ' })).not.toBeNull();
    expect(validateRating({ score: 3, comment: 'a'.repeat(1000) })).toBeNull();
    expect(validateRating({ score: 3, comment: 'a'.repeat(1001) })).not.toBeNull();
  });
});

describe('validateAll and completeRatings', () => {
  const drafts = {
    a: { score: 4, comment: ' tốt ' },
    b: { score: null, comment: 'x' },
  };
  it('reports each incomplete ratee', () => {
    expect(Object.keys(validateAll(['a', 'b', 'c'], drafts))).toEqual(['b', 'c']);
  });
  it('keeps only complete ratings, trimmed', () => {
    expect(completeRatings(['a', 'b', 'c'], drafts)).toEqual([
      { rateeMemberId: 'a', score: 4, comment: 'tốt' },
    ]);
  });
});

describe('localInputToIso', () => {
  const now = new Date('2026-03-01T00:00:00.000Z');
  it('rejects empty, invalid and past values', () => {
    expect(localInputToIso('', now)).toBeNull();
    expect(localInputToIso('abc', now)).toBeNull();
    expect(localInputToIso('2020-01-01T10:00', now)).toBeNull();
  });
  it('returns a UTC ISO instant for a future value', () => {
    expect(localInputToIso('2030-01-01T10:00', now)).toMatch(/^2030-01-01T\d\d:\d\d:00\.000Z$/);
  });
});

describe('deadlineInDays', () => {
  it('gives the end of the day and crosses a month', () => {
    expect(deadlineInDays(7, new Date(2026, 11, 28, 9, 30))).toBe('2027-01-04T23:59');
  });
});
