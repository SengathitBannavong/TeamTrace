import { describe, expect, it } from 'vitest';
import { flagView, type FlagState } from './flag';

describe('flagView', () => {
  it('maps each state for the instructor', () => {
    expect(flagView('open')).toMatchObject({ label: 'Mở', tone: 'amber' });
    expect(flagView('awaiting')).toMatchObject({ label: 'Chờ giải trình', tone: 'amber' });
    expect(flagView('confirmed')).toMatchObject({ label: 'Free-rider (đã xác nhận)', tone: 'red' });
    expect(flagView('rejected')).toMatchObject({ label: 'Đã bác bỏ', tone: 'gray' });
  });

  it.each<[FlagState, string]>([
    ['open', 'Cần giảng viên xem xét'],
    ['awaiting', 'Cần bạn giải trình'],
    ['confirmed', 'Giảng viên đã xác nhận'],
    ['rejected', 'Đã bác bỏ'],
  ])('tells a student the state without red or "Free-rider" (%s)', (state, label) => {
    const v = flagView(state, 'student');
    expect(v.label).toBe(label);
    expect(v.tone).not.toBe('red');
    expect(v.label).not.toMatch(/free-rider/i);
  });

  it('uses "Free-rider" only for the confirmed state', () => {
    const states: FlagState[] = ['open', 'awaiting', 'rejected'];
    for (const s of states) expect(flagView(s).label).not.toMatch(/free-rider/i);
  });
});
