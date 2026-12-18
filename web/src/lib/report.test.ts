import { describe, expect, it } from 'vitest';
import type { ReportGroup, ReportMember } from '@/api/report';
import { countOpenFlags, groupLabelText, isExcluded, isRunFinished, maxActivity } from './report';

const member = (status?: NonNullable<ReportMember['flag']>['status']): ReportMember => ({
  memberId: 'm',
  name: 'n',
  contributionScore: 1,
  indicators: {},
  flag: status ? { id: 'f', status, source: 'RULE' } : null,
});

describe('countOpenFlags', () => {
  it('counts OPEN and AWAITING_EXPLANATION only', () => {
    const g = {
      members: [member('OPEN'), member('AWAITING_EXPLANATION'), member('CONFIRMED'), member()],
    };
    expect(countOpenFlags(g)).toBe(2);
  });
});

describe('groupLabelText', () => {
  it('maps every label and null', () => {
    expect(groupLabelText('WORK_CONCENTRATED')).toBe('Tập trung công việc');
    expect(groupLabelText('TOO_EARLY')).toBe('Còn quá sớm');
    expect(groupLabelText('INSUFFICIENT_DATA')).toBe('Chưa đủ dữ liệu');
    expect(groupLabelText(null)).toBe('Không có nhãn');
  });
});

describe('isRunFinished', () => {
  it('stops polling on any status but RUNNING', () => {
    expect(isRunFinished('RUNNING')).toBe(false);
    expect(isRunFinished('SUCCEEDED')).toBe(true);
    expect(isRunFinished('FAILED')).toBe(true);
  });
});

describe('isExcluded / maxActivity', () => {
  it('detects excluded Indicators', () => {
    const g: Pick<ReportGroup, 'excludedIndicators'> = { excludedIndicators: ['I5'] };
    expect(isExcluded(g, 'I5')).toBe(true);
    expect(isExcluded(g, 'I1')).toBe(false);
  });
  it('never returns less than 1', () => {
    expect(maxActivity([])).toBe(1);
    expect(maxActivity([{ commits: 4, tasksDone: 2, reviews: 7 }])).toBe(7);
  });
});
