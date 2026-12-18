import type { FlagStatus } from '@/api/report';
import { FlagBadge } from '@/components/FlagBadge';
import { badgeState, STATUS_LABEL } from '@/lib/flagReview';

export function FlagStatusBadge({ status }: { status: FlagStatus }) {
  const state = badgeState(status);
  if (state) return <FlagBadge state={state} />;
  return (
    <span className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs text-secondary-foreground">
      {STATUS_LABEL[status]}
    </span>
  );
}
