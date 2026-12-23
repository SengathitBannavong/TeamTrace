import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import type { FlagEvent } from '@/api/flags';
import {
  availableActions,
  badgeState,
  decisionErrorMessage,
  eventText,
  isConflict,
  reasonError,
  suggestedAssessments,
  splitExplanation,
  modelSilentText,
} from './flagReview';

const event = (over: Partial<FlagEvent>): FlagEvent => ({
  fromStatus: 'OPEN',
  toStatus: 'CONFIRMED',
  actorName: 'Cô Lan',
  reason: 'Không có commit nào trong 4 tuần',
  contributionScore: 0.3,
  occurredAt: '2026-12-18T10:00:00Z',
  ...over,
});

describe('reasonError', () => {
  it('requires 10 to 2000 characters after trimming', () => {
    expect(reasonError('   ngắn   ')).toMatch(/ít nhất 10/);
    expect(reasonError('Đủ mười ký tự rồi')).toBeNull();
    expect(reasonError('x'.repeat(2001))).toMatch(/tối đa 2000/);
  });
});

describe('availableActions', () => {
  it('follows the flag lifecycle', () => {
    expect(availableActions('OPEN')).toEqual(['confirm', 'reject', 'request-explanation']);
    expect(availableActions('AWAITING_EXPLANATION')).toEqual(['confirm', 'reject']);
    expect(availableActions('CONFIRMED')).toEqual(['reopen']);
    expect(availableActions('REJECTED')).toEqual(['reopen']);
    expect(availableActions('AUTO_CLOSED')).toEqual([]);
  });
});

describe('decision errors', () => {
  it('turns a version conflict into a reload message', () => {
    const err = new ApiError(409, 'VERSION_CONFLICT', 'Another Instructor decided');
    expect(isConflict(err)).toBe(true);
    expect(decisionErrorMessage(err)).toMatch(/cập nhật/);
  });

  it('explains a closed Project and an invalid transition', () => {
    const closed = new ApiError(409, 'CONFLICT', 'closed', { reason: 'PROJECT_CLOSED' });
    expect(decisionErrorMessage(closed)).toMatch(/đã đóng/);
    expect(decisionErrorMessage(new ApiError(409, 'INVALID_TRANSITION', 'x'))).toMatch(
      /trạng thái/,
    );
    expect(isConflict(closed)).toBe(false);
  });
});

describe('eventText', () => {
  it('names the Instructor who decided', () => {
    expect(eventText(event({}))).toBe('Xác nhận Free-rider bởi Cô Lan');
    expect(eventText(event({ fromStatus: 'CONFIRMED', toStatus: 'OPEN' }))).toBe(
      'Mở lại bởi Cô Lan',
    );
  });

  it('marks system events', () => {
    expect(eventText(event({ fromStatus: null, toStatus: 'OPEN', actorName: null }))).toBe(
      'Hệ thống tạo cờ',
    );
    expect(
      eventText(event({ fromStatus: 'CONFIRMED', reason: 'DATA_CHANGED', actorName: null })),
    ).toMatch(/Số liệu/);
    expect(eventText(event({ toStatus: 'AUTO_CLOSED', actorName: null }))).toBe(
      'Hệ thống tự đóng cờ',
    );
  });
});

describe('badgeState', () => {
  it('has no badge for a flag the system closed', () => {
    expect(badgeState('CONFIRMED')).toBe('confirmed');
    expect(badgeState('AUTO_CLOSED')).toBeNull();
  });
});

describe('suggestedAssessments (FR31)', () => {
  it('follows the Indicators below the threshold and always offers an interview', () => {
    const only = suggestedAssessments([{ code: 'I3', value: 0.1 }]);
    expect(only).toHaveLength(2);
    expect(only[0]).toMatch(/Kiểm tra kiến thức/);
    expect(suggestedAssessments([{ code: 'I1', value: 1 }])).toHaveLength(1);
  });
});

describe('splitExplanation', () => {
  it('separates what the rules found from what the model found', () => {
    expect(
      splitExplanation(
        'Contribution Score 0.39, dưới ngưỡng 0.5; I1, I3 dưới 0.5; Mô hình thấy bất thường ở I4 (0.01)',
      ),
    ).toEqual({
      rules: ['Contribution Score 0.39, dưới ngưỡng 0.5', 'I1, I3 dưới 0.5'],
      model: ['bất thường ở I4 (0.01)'],
    });
    expect(splitExplanation('Mô hình thấy bất thường ở I4 (0.06)').rules).toEqual([]);
  });
});

describe('modelSilentText', () => {
  it('tells a model that did not run from one that found nothing', () => {
    expect(modelSilentText('HYBRID')).toContain('Không thấy bất thường');
    expect(modelSilentText('RULES_ONLY_FEW_STUDENTS')).toContain('không chạy');
    expect(modelSilentText()).not.toContain('không chạy');
  });
});
