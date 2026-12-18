import { describe, expect, it } from 'vitest';
import { formatDate, formatTimestamp } from './date';

describe('formatDate', () => {
  it('formats an ISO date as dd/MM/yyyy without shifting the day', () => {
    expect(formatDate('2026-11-26')).toBe('26/11/2026');
    expect(formatDate('2026-11-26T23:30:00.000Z')).toBe('26/11/2026');
  });

  it('formats a Date in local time and pads day and month', () => {
    expect(formatDate(new Date(2026, 0, 5, 23, 59))).toBe('05/01/2026');
  });

  it('returns an empty string for an invalid date', () => {
    expect(formatDate('not a date')).toBe('');
  });
});

describe('formatTimestamp', () => {
  it('formats an analysis timestamp with date and time', () => {
    expect(formatTimestamp('2026-11-26T10:30:00.000Z')).toMatch(/\d{1,2}:\d{2}/);
    expect(formatTimestamp('not a timestamp')).toBe('');
  });
});
