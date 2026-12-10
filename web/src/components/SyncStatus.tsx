import { cn } from 'cn';
import { formatDate } from '@/lib/date';

type SyncStatusProps =
  | { status: 'ok'; syncedAt: Date | string; analyzedAt?: Date | string }
  | { status: 'error'; dataUntil: Date | string };

// Dates only (UI-R1): the time of a sync is never shown.
export function SyncStatus(props: SyncStatusProps) {
  const ok = props.status === 'ok';
  const text = ok
    ? `Đồng bộ GitHub: ${formatDate(props.syncedAt)}${props.analyzedAt ? ` · Phân tích: ${formatDate(props.analyzedAt)}` : ''}`
    : `Đồng bộ lỗi · dữ liệu đến ${formatDate(props.dataUntil)}`;
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm',
        ok
          ? 'border-success-border bg-success-bg text-success-fg'
          : 'border-alert-border bg-alert-bg text-alert-fg',
      )}
    >
      <span className={cn('size-2 rounded-full', ok ? 'bg-success' : 'bg-alert')} />
      {text}
    </div>
  );
}
