import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '@/api/client';
import { listProjectFlags, type FlagRecord } from '@/api/flags';
import type { FlagStatus } from '@/api/report';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { FlagStatusBadge } from '@/components/FlagStatusBadge';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/date';
import { SOURCE_LABEL, STATUS_LABEL } from '@/lib/flagReview';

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
      <header>
        <Link
          to={`/instructor/projects/${projectId}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Tổng quan Project
        </Link>
        <h1 className="text-xl font-semibold">Contribution Flag</h1>
      </header>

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
            <li key={f.id}>
              <Link
                to={`/instructor/projects/${projectId}/flags/${f.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4 hover:bg-muted"
              >
                <span>
                  <span className="font-medium">{f.studentName}</span>
                  <span className="text-sm text-muted-foreground"> · {f.groupName}</span>
                </span>
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  {SOURCE_LABEL[f.source]} · {formatDate(f.createdAt)}
                  <FlagStatusBadge status={f.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
