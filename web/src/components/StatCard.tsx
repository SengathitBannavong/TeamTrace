import type { ReactNode } from 'react';
import { cn } from 'cn';

type StatCardProps = {
  label: string;
  value: ReactNode;
  hint?: string;
  highlight?: boolean;
};

export function StatCard({ label, value, hint, highlight }: StatCardProps) {
  return (
    <div className={cn('rounded-xl border bg-card p-4', highlight && 'border-warning-border')}>
      <div className="text-sm text-secondary-foreground">{label}</div>
      <div className={cn('mt-1 text-3xl font-bold', highlight && 'text-warning-fg')}>{value}</div>
      {hint && (
        <div className={cn('mt-1 text-xs text-muted-foreground', highlight && 'text-warning-fg')}>
          {hint}
        </div>
      )}
    </div>
  );
}
