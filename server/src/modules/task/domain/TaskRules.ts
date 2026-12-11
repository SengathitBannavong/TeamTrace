import { COMPLEXITY_POINTS, type ComplexityPoints } from './Task.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// Project dates are calendar days in Asia/Ho_Chi_Minh (UTC+7, no DST), as for commit days (BR-25).
const VN_OFFSET = 7 * HOUR;

export function isComplexityPoints(value: number): value is ComplexityPoints {
  return (COMPLEXITY_POINTS as readonly number[]).includes(value);
}

// BR-09: from the first moment of the start day to the last moment of the end day.
export function isWithinProjectPeriod(
  deadline: Date,
  period: { startDate: Date; endDate: Date },
): boolean {
  const from = period.startDate.getTime() - VN_OFFSET;
  const to = period.endDate.getTime() + DAY - VN_OFFSET - 1;
  const at = deadline.getTime();
  return at >= from && at <= to;
}
