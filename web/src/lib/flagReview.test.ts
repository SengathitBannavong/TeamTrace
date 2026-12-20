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
