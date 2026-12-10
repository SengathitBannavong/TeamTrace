import type { ReactNode } from 'react';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card px-6 py-8 text-center">
      <div className="font-semibold">{title}</div>
      {description && <p className="max-w-md text-sm text-secondary-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
