import type { ActivityDay } from '../domain/Report.js';

const VIETNAM_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

// NFR-13: the same calendar day the Git repository uses for commits (Asia/Ho_Chi_Minh).
export const dayInVietnam = (date: Date): string => VIETNAM_DAY.format(date);

export function countActivityPerDay(input: {
  from: string;
  to: string;
  commitDays: string[];
  taskDoneDays: string[];
  reviewDays: string[];
}): ActivityDay[] {
  const days = new Map<string, ActivityDay>();
  for (let t = Date.parse(input.from); t <= Date.parse(input.to); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    days.set(date, { date, commits: 0, tasksDone: 0, reviews: 0 });
  }
  const count = (list: string[], key: 'commits' | 'tasksDone' | 'reviews') => {
    for (const day of list) {
      const entry = days.get(day);
      if (entry) entry[key] += 1;
    }
  };
  count(input.commitDays, 'commits');
  count(input.taskDoneDays, 'tasksDone');
  count(input.reviewDays, 'reviews');
  return [...days.values()];
}
