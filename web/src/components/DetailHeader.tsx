import type { ReactNode } from 'react';
import { cn } from 'cn';

type DetailHeaderProps = {
  /** h2 when a page shows several of these. */
  as?: 'h1' | 'h2';
  title: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  // An empty value leaves its label out.
  facts: { label: string; value: ReactNode }[];
  /** A last part of the same card, such as the members of a Group. */
  footer?: ReactNode;
};

/** The head of a Project, Group, Student or flag page: who it is, what can be done, then the facts by label. */
export function DetailHeader({
  as: Title = 'h1',
  title,
  actions,
  children,
  facts,
  footer,
}: DetailHeaderProps) {
  const shown = facts.filter(({ value }) => value);
  return (
    <div className={cn('rounded-xl border bg-card', Title === 'h1' && 'mt-2')}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1">
          <Title
            className={cn('font-semibold wrap-anywhere', Title === 'h1' ? 'text-2xl' : 'text-lg')}
          >
            {title}
          </Title>
          {children}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {shown.length > 0 && (
        <dl className="flex flex-wrap gap-x-10 gap-y-3 border-t px-4 py-3">
          {shown.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 font-medium wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {footer && <div className="border-t p-4">{footer}</div>}
    </div>
  );
}
