import { cn } from 'cn';

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';

const STATUS: Record<TaskStatus, { label: string; className: string }> = {
  TODO: { label: 'To Do', className: 'bg-secondary text-secondary-foreground' },
  IN_PROGRESS: { label: 'In Progress', className: 'bg-info-bg text-accent-foreground' },
  IN_REVIEW: { label: 'In Review', className: 'bg-purple-bg text-purple-fg' },
  DONE: { label: 'Done', className: 'bg-success-bg text-success-fg' },
};

export function TaskStatusBadge({ status, className }: { status: TaskStatus; className?: string }) {
  const s = STATUS[status];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        s.className,
        className,
      )}
    >
      {s.label}
    </span>
  );
}
