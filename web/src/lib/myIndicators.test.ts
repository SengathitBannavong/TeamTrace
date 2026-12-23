import { describe, expect, it } from 'vitest';
import type { MemberFlag } from '@/api/report';
import { indicatorRows, openFlags, scoreMeaning, scoreText } from './myIndicators';

const run = { id: 'r', finishedAt: '2026-12-08T06:00:00Z', mode: 'HYBRID' };

describe('indicatorRows', () => {
  it('shows all six Indicators, values first-class and the excluded ones marked', () => {
    const rows = indicatorRows({
      analysisRun: run,
      excludedIndicators: ['I5'],
      indicators: { I1: 0.3, I2: 0.5, I3: 0.4, I4: 0.35, I6: 0.6 },
    });
    expect(rows.map((r) => r.key)).toEqual(['I1', 'I2', 'I3', 'I4', 'I5', 'I6']);
    expect(rows[0]).toMatchObject({ kind: 'value', value: 0.3 });
    expect(rows[4]).toMatchObject({ key: 'I5', kind: 'excluded' });
  });

  it('marks every Indicator pending before the first analysis', () => {
    const rows = indicatorRows({ analysisRun: null, excludedIndicators: [], indicators: {} });
    expect(rows.every((r) => r.kind === 'pending')).toBe(true);
  });
});

describe('scoreText', () => {
  it('gives the score, or says why there is none', () => {
    expect(scoreText({ analysisRun: run, contributionScore: 0.4249 })).toBe('0.42');
    expect(scoreText({ analysisRun: run, contributionScore: null })).toBe(
      'Chưa đủ dữ liệu để tính',
    );
    expect(scoreText({ analysisRun: null, contributionScore: null })).toBe('Chưa có phân tích');
  });
});

describe('scoreMeaning', () => {
  it('compares the shown score with the Group average', () => {
    expect([0.77, 0.95, 1.05, 1.06].map(scoreMeaning)).toEqual([
      'thấp hơn trung bình Group',
      'bằng trung bình Group',
      'bằng trung bình Group',
      'cao hơn trung bình Group',
    ]);
  });
});

describe('openFlags', () => {
  const flag = (status: MemberFlag['status']): MemberFlag => ({
    id: status,
    status,
    source: 'RULE',
    explanation: 'I1 0.30 × Fair Share',
    createdAt: '2026-12-08T06:00:00Z',
    decision: null,
  });

  it('keeps only flags still waiting for the Instructor', () => {
    const flags = ['OPEN', 'AWAITING_EXPLANATION', 'REJECTED', 'AUTO_CLOSED', 'CONFIRMED'].map(
      (s) => flag(s as MemberFlag['status']),
    );
    expect(openFlags({ flags }).map((f) => f.status)).toEqual(['OPEN', 'AWAITING_EXPLANATION']);
  });
});
