import type { ReactNode } from 'react';
import { cn } from 'cn';
import { formatDate } from '@/lib/date';

export const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-border text-[10px] font-semibold text-secondary-foreground',
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

type TaskCardProps = {
  code: string;
  points: number;
  title: string;
  assignee: string;
  dueDate: Date | string;
  overdue?: boolean;
  action?: ReactNode;
  onOpen?: () => void;
  className?: string;
};

export function TaskCard({
  code,
  points,
  title,
  assignee,
  dueDate,
  overdue,
  action,
  onOpen,
  className,
}: TaskCardProps) {
  return (
    <div
      className={cn(
        'relative space-y-2 rounded-lg border bg-card p-3 shadow-sm',
        onOpen && 'transition-colors hover:border-primary/50',
        className,
      )}
    >
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="font-mono">{code}</span>
        <span className="rounded bg-secondary px-1.5 py-0.5 font-semibold text-secondary-foreground">
          {points} pts
        </span>
      </div>
      <div className="text-sm font-semibold">
        {onOpen ? (
          // The button covers the whole card; the action below stays above it.
          <button
            type="button"
            onClick={onOpen}
            className="w-full cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {title}
          </button>
        ) : (
          title
        )}
      </div>
      <div className="space-y-1.5 text-xs text-secondary-foreground">
        <span className="flex min-w-0 items-center gap-1.5">
          <Avatar name={assignee} />
          <span className="truncate">{assignee}</span>
        </span>
        <span className={cn('block', overdue && 'font-semibold text-danger-fg')}>
          {overdue ? 'Quá hạn' : 'Hạn'} {formatDate(dueDate)}
        </span>
      </div>
      {action && <div className="relative">{action}</div>}
    </div>
  );
}
