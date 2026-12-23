import type { ActivityDay } from '@/api/report';
import { formatDate } from '@/lib/date';
import { maxActivity } from '@/lib/report';

const SERIES = [
  { key: 'commits', label: 'Commit', color: 'bg-chart-1' },
  { key: 'tasksDone', label: 'Task xong', color: 'bg-chart-4' },
  { key: 'reviews', label: 'Review', color: 'bg-chart-3' },
] as const;

const MAX_LABELS = 10;

// Every day of the period fits the width, one stacked bar per day (NFR-13: never per hour).
export function ActivityChart({ days }: { days: ActivityDay[] }) {
  const peak = maxActivity(days);
  const totals = SERIES.map((s) => ({ ...s, total: days.reduce((n, d) => n + d[s.key], 0) }));
  const weeksPerLabel = Math.max(1, Math.ceil(days.length / 7 / MAX_LABELS));

  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {totals.map((s) => (
          <span key={s.key}>
            <i className={`mr-1.5 inline-block size-2.5 rounded-xs ${s.color}`} />
            {s.label} <span className="font-semibold">{s.total}</span>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <div className="flex h-36 flex-col justify-between text-right text-[11px] leading-none text-muted-foreground">
          <span>{peak}</span>
          <span>0</span>
        </div>
        <div
          role="img"
          aria-label={`Hoạt động từ ${formatDate(days[0]!.date)} đến ${formatDate(days.at(-1)!.date)}: ${totals.map((s) => `${s.total} ${s.label}`).join(', ')}`}
          className="min-w-0 flex-1 pb-5"
        >
          <div className="flex h-36 border-y">
            {days.map((d, i) => (
              <div
                key={d.date}
                className="relative flex h-full min-w-0 flex-1 flex-col-reverse px-px hover:bg-muted"
                title={`${formatDate(d.date)}: ${d.commits} commit, ${d.tasksDone} Task xong, ${d.reviews} review`}
              >
                {SERIES.map((s) => (
                  <div
                    key={s.key}
                    className={s.color}
                    style={{ height: `${(d[s.key] / peak) * 100}%` }}
                  />
                ))}
                {i % (7 * weeksPerLabel) === 0 && i < days.length - 3 && (
                  <span className="absolute top-full left-0 pt-1.5 text-[11px] leading-none text-muted-foreground">
                    {formatDate(d.date).slice(0, 5)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
