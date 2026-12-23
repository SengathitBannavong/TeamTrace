import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { InstructorFeedback } from '@/api/feedback';
import { formatDate } from '@/lib/date';

const RECENT = 5;

type Props = {
  items: InstructorFeedback[];
  /** The bold text at the start of a row: whom it was sent to. */
  heading: (item: InstructorFeedback) => string;
  /** A small second line under the heading. */
  subheading?: (item: InstructorFeedback) => string | undefined;
  /** A reader sees who wrote it, and the newest one already open. */
  reading?: boolean;
};

/** Feedback as one-line rows, newest first; a row opens to the full text. */
export function FeedbackList({ items, heading, subheading, reading = false }: Props) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, RECENT);
  return (
    <div className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
      {shown.map((item, i) => (
        // One name for all: opening a row closes the other one, so the list stays short.
        <details key={item.id} name="feedback" className="group" open={reading && i === 0}>
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-muted [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1 sm:w-48 sm:flex-none">
              <span className="block truncate font-medium">{heading(item)}</span>
              {subheading?.(item) && (
                <span className="block truncate text-xs text-muted-foreground">
                  {subheading(item)}
                </span>
              )}
            </span>
            <span className="order-last w-full truncate text-secondary-foreground group-open:invisible max-sm:group-open:hidden sm:order-none sm:w-0 sm:flex-1">
              {item.content}
            </span>
            <time dateTime={item.createdAt} className="text-xs text-muted-foreground">
              {formatDate(item.createdAt)}
            </time>
            <ChevronDown
              aria-hidden
              className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="space-y-2 px-4 pb-4">
            <p className="max-h-60 overflow-y-auto wrap-anywhere whitespace-pre-wrap">
              {item.content}
            </p>
            {reading && <p className="text-xs text-muted-foreground">Từ {item.instructorName}</p>}
          </div>
        </details>
      ))}
      {items.length > RECENT && (
        <button
          type="button"
          className="w-full px-4 py-2.5 text-primary hover:bg-muted"
          onClick={() => setAll(!all)}
        >
          {all ? 'Thu gọn' : `Xem ${items.length - RECENT} nhận xét cũ hơn`}
        </button>
      )}
    </div>
  );
}
