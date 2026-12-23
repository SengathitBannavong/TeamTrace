import { Bot, ListChecks } from 'lucide-react';
import { cn } from 'cn';
import { modelSilentText, splitExplanation } from '@/lib/flagReview';

// Both detectors are always shown, so one look tells who raised the flag: the rules, the model or both.
export function FlagExplanation({ text, mode }: { text: string; mode?: string }) {
  const { rules, model } = splitExplanation(text);
  const detectors = [
    { name: 'Quy tắc', Icon: ListChecks, reasons: rules, silent: 'Không vi phạm quy tắc nào.' },
    {
      name: 'Mô hình (Isolation Forest)',
      Icon: Bot,
      reasons: model,
      silent: modelSilentText(mode),
    },
  ];
  return (
    <div className="space-y-2 text-sm">
      {rules.length > 0 && model.length > 0 && (
        <p className="font-medium">Cả quy tắc và mô hình cùng gắn cờ</p>
      )}
      <ul className="grid gap-2 sm:grid-cols-2">
        {detectors.map(({ name, Icon, reasons, silent }) => {
          const flagged = reasons.length > 0;
          return (
            <li
              key={name}
              className={cn(
                'rounded-lg border p-3',
                flagged ? 'border-warning-border bg-warning-bg' : 'border-dashed',
              )}
            >
              <p className="flex items-center gap-2 font-medium">
                <Icon className="size-4 shrink-0" aria-hidden />
                {name}
                <span
                  className={cn(
                    'ml-auto text-xs',
                    flagged ? 'text-warning-fg' : 'font-normal text-muted-foreground',
                  )}
                >
                  {flagged ? 'Có gắn cờ' : 'Không gắn cờ'}
                </span>
              </p>
              {flagged ? (
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {reasons.map((r) => (
                    <li key={r} className="first-letter:uppercase">
                      {r}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-muted-foreground">{silent}</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
