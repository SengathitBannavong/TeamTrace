import { describe, expect, it } from 'vitest';
import type { MyReport } from '@/api/report';
import { studentTabs } from './studentTabs';

const labels = (group?: Partial<MyReport>) =>
  studentTabs('p1', group as MyReport | undefined).map((tab) => tab.label);

describe('studentTabs', () => {
  it('shows only what the Student can open', () => {
    expect(labels()).toEqual(['Group']);
    expect(labels({ groupId: 'g1', isLeader: false })).toEqual([
      'Group',
      'Bảng Task',
      'Repository',
    ]);
    expect(labels({ groupId: 'g1', isLeader: true })).toContain('Indicator của Group');
  });
});
