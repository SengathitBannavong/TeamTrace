import { describe, expect, it } from 'vitest';
import { flagView, type FlagState } from './flag';

describe('flagView', () => {
  it('maps each state for the instructor', () => {
    expect(flagView('open')).toMatchObject({ label: 'Mở', tone: 'amber' });
    expect(flagView('awaiting')).toMatchObject({ label: 'Chờ giải trình', tone: 'amber' });
    expect(flagView('confirmed')).toMatchObject({ label: 'Free-rider (đã xác nhận)', tone: 'red' });
    expect(flagView('rejected')).toMatchObject({ label: 'Đã bác bỏ', tone: 'gray' });
  });

  it.each<FlagState>(['open', 'awaiting', 'confirmed', 'rejected'])(
    'never shows a student red or "Free-rider" (%s)',
    (state) => {
      const v = flagView(state, 'student');
      expect(v.tone).toBe('amber');
      expect(v.label).toBe('Cần giảng viên xem xét');
      expect(v.label).not.toMatch(/free-rider/i);
    },
  );

  it('uses "Free-rider" only for the confirmed state', () => {
    const states: FlagState[] = ['open', 'awaiting', 'rejected'];
    for (const s of states) expect(flagView(s).label).not.toMatch(/free-rider/i);
  });
});
