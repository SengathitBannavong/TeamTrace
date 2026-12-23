import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { ApiError } from '@/api/client';
import { listProjectFlags, type FlagRecord } from '@/api/flags';
import type { FlagStatus } from '@/api/report';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { FlagRow } from '@/components/FlagRow';
import { Button } from '@/components/ui/button';
import { STATUS_LABEL } from '@/lib/flagReview';

const FILTERS: (FlagStatus | undefined)[] = [
  undefined,
  'OPEN',
  'AWAITING_EXPLANATION',
  'CONFIRMED',
  'REJECTED',
  'AUTO_CLOSED',
];

export function InstructorFlagsPage() {
  const { projectId = '' } = useParams();
  const [status, setStatus] = useState<FlagStatus | undefined>(undefined);
  const [loaded, setLoaded] = useState<{ status?: FlagStatus; flags: FlagRecord[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listProjectFlags(projectId, status)
      .then((r) => {
        if (!active) return;
        setLoaded({ status, flags: r.flags });
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách cờ.');
      });
    return () => {
      active = false;
    };
  }, [projectId, status]);

  const flags = loaded && loaded.status === status ? loaded.flags : null;

  return (
    <div className="space-y-4">
      <AiNotice />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc theo trạng thái">
        {FILTERS.map((s) => (
          <Button
            key={s ?? 'ALL'}
            size="sm"
            variant={status === s ? 'primary' : 'outline'}
            onClick={() => setStatus(s)}
          >
            {s ? STATUS_LABEL[s] : 'Tất cả'}
          </Button>
        ))}
      </div>

      {error ? (
        <EmptyState title="Không tải được danh sách cờ" description={error} />
      ) : flags === null ? (
        <p className="text-sm text-muted-foreground">Đang tải…</p>
      ) : flags.length === 0 ? (
        <EmptyState title="Không có cờ nào" />
      ) : (
        <ul className="space-y-2">
          {flags.map((f) => (
            <FlagRow key={f.id} flag={f} />
          ))}
        </ul>
      )}
    </div>
  );
}
