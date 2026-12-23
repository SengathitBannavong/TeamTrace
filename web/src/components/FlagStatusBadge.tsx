import type { FlagStatus } from '@/api/report';
import { FlagBadge } from '@/components/FlagBadge';
import type { FlagViewer } from '@/lib/flag';
import { badgeState, STATUS_LABEL } from '@/lib/flagReview';

export function FlagStatusBadge({
  status,
  viewer = 'instructor',
}: {
  status: FlagStatus;
  viewer?: FlagViewer;
}) {
  const state = badgeState(status);
  if (state) return <FlagBadge state={state} viewer={viewer} />;
  return (
    <span className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs text-secondary-foreground">
      {viewer === 'student' ? 'Đã đóng' : STATUS_LABEL[status]}
    </span>
  );
}
