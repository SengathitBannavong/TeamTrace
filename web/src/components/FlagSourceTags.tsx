import { Bot, ListChecks } from 'lucide-react';
import type { FlagRecord } from '@/api/flags';

const TAG =
  'inline-flex items-center justify-self-start gap-1 whitespace-nowrap rounded-md bg-secondary px-2 py-0.5 text-xs text-secondary-foreground';

// One tag per detector; two tags mean both raised the flag. The columns are those of FlagRow.
export function FlagSourceTags({ source }: { source: FlagRecord['source'] }) {
  return (
    <>
      {source !== 'MODEL' && (
        <span className={`${TAG} @3xl:col-start-4`}>
          <ListChecks className="size-3.5" aria-hidden /> Quy tắc
        </span>
      )}
      {source !== 'RULE' && (
        <span className={`${TAG} @3xl:col-start-5`}>
          <Bot className="size-3.5" aria-hidden /> Mô hình
        </span>
      )}
    </>
  );
}
