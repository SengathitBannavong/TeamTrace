import type { ReactNode } from 'react';

type DetailHeaderProps = {
  title: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  // An empty value leaves its label out.
  facts: { label: string; value: ReactNode }[];
};

/** The head of a Project, Group, Student or flag page: who it is, what can be done, then the facts by label. */
export function DetailHeader({ title, actions, children, facts }: DetailHeaderProps) {
  const shown = facts.filter(({ value }) => value);
  return (
    <div className="mt-2 rounded-xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold wrap-anywhere">{title}</h1>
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
    </div>
  );
}
