import { describe, expect, it } from 'vitest';
import type { ReportMember } from '@/api/report';
import { leaderRows } from './leaderView';

const member = (memberId: string, isLeader: boolean): ReportMember => ({
  memberId,
  name: memberId,
  isLeader,
  contributionScore: isLeader ? 1.6 : null,
  indicators: isLeader ? { I1: 2.1, I5: 0.9, I6: 1.1 } : { I1: 0.3, I3: 0.4, I5: 0.7 },
  flag: isLeader ? { id: 'f', status: 'OPEN', source: 'RULE' } : null,
});

describe('leaderRows', () => {
  const rows = leaderRows({
    members: [member('lan', true), member('alice', false)],
    excludedIndicators: ['I5'],
  });

  it('lists I1–I5 for every member and never I6, a score or a flag', () => {
    for (const row of rows) {
      expect(row.indicators.map((i) => i.key)).toEqual(['I1', 'I2', 'I3', 'I4', 'I5']);
      expect(row).not.toHaveProperty('contributionScore');
      expect(row).not.toHaveProperty('flag');
    }
  });

  it('shows values, with nothing for excluded or missing Indicators', () => {
    const alice = rows.find((r) => r.memberId === 'alice')!;
    expect(alice.indicators.find((i) => i.key === 'I1')?.value).toBe(0.3);
    expect(alice.indicators.find((i) => i.key === 'I2')?.value).toBeNull();
    expect(alice.indicators.find((i) => i.key === 'I5')?.value).toBeNull();
  });
});
