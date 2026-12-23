import { describe, expect, it } from 'vitest';
import type { ReportGroup, ReportMember, SourceTask } from '@/api/report';
import {
  incompleteDataText,
  analysisModeText,
  countOpenFlags,
  flagState,
  groupLabelText,
  indicatorSource,
  isDoneOnTime,
  isExcluded,
  isRunFinished,
  maxActivity,
  shortSha,
  tasksForIndicator,
} from './report';

const member = (status?: NonNullable<ReportMember['flag']>['status']): ReportMember => ({
  memberId: 'm',
  name: 'n',
  isLeader: false,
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

describe('analysisModeText', () => {
  it('says why only the rules ran, and passes an unknown mode through', () => {
    expect(analysisModeText('HYBRID').value).toBe('Quy tắc và mô hình');
    expect(analysisModeText('RULES_ONLY_FEW_STUDENTS').hint).toContain('Dưới 20');
    expect(analysisModeText('RULES_ONLY_MODEL_FAILED').hint).toContain('lỗi');
    expect(analysisModeText('NEW').value).toBe('NEW');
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
    expect(maxActivity([{ commits: 4, tasksDone: 2, reviews: 7 }])).toBe(13);
  });
});

const task = (over: Partial<SourceTask>): SourceTask => ({
  id: 't',
  title: 'Task',
  complexityPoints: 3,
  deadline: '2026-10-10T00:00:00Z',
  status: 'IN_PROGRESS',
  doneAt: null,
  ...over,
});

describe('member report sources', () => {
  it('maps every Indicator to the data it is computed from', () => {
    expect(['I1', 'I2', 'I3', 'I4', 'I5', 'I6'].map((k) => indicatorSource(k as never))).toEqual([
      'tasks',
      'tasks',
      'commits',
      'commits',
      'reviews',
      'peerReviews',
    ]);
  });

  it('lists Done Tasks for I1 and Done or overdue Tasks for I2', () => {
    const done = task({ id: 'done', status: 'DONE', doneAt: '2026-10-09T00:00:00Z' });
    const overdue = task({ id: 'overdue', deadline: '2026-10-01T00:00:00Z' });
    const open = task({ id: 'open' });
    const now = new Date('2026-10-05T00:00:00Z');
    expect(tasksForIndicator('I1', [done, overdue, open], now).map((t) => t.id)).toEqual(['done']);
    expect(tasksForIndicator('I2', [done, overdue, open], now).map((t) => t.id)).toEqual([
      'done',
      'overdue',
    ]);
    expect(tasksForIndicator('I3', [done], now)).toEqual([]);
  });

  it('tells on-time from late Tasks', () => {
    expect(isDoneOnTime(task({ status: 'DONE', doneAt: '2026-10-09T00:00:00Z' }))).toBe(true);
    expect(isDoneOnTime(task({ status: 'DONE', doneAt: '2026-10-11T00:00:00Z' }))).toBe(false);
    expect(isDoneOnTime(task({}))).toBe(false);
  });

  it('shortens a SHA and maps flag statuses, leaving AUTO_CLOSED without a badge', () => {
    expect(shortSha('0123456789abcdef')).toBe('0123456');
    expect(flagState('AWAITING_EXPLANATION')).toBe('awaiting');
    expect(flagState('AUTO_CLOSED')).toBeNull();
  });
});

describe('incompleteDataText (BR-26)', () => {
  it('warns only above 20 %', () => {
    expect(incompleteDataText(null)).toBeNull();
    expect(incompleteDataText(0)).toBeNull();
    expect(incompleteDataText(0.2)).toBeNull();
    expect(incompleteDataText(0.204)).toContain('20,4%');
    expect(incompleteDataText(0.3)).toContain('30%');
  });
});
