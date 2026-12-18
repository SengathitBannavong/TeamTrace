import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '@/api/client';
import { listMyFlags, type FlagRecord } from '@/api/flags';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { FlagBadge } from '@/components/FlagBadge';
import { formatDate } from '@/lib/date';
import { canAnswer } from '@/lib/flagExplanation';

export function StudentFlagsPage() {
  const [flags, setFlags] = useState<FlagRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listMyFlags()
      .then((r) => {
        if (active) setFlags(r.flags);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Không thể tải cờ của bạn.');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Cờ đóng góp của tôi</h1>
      <AiNotice />
      {error ? (
        <EmptyState title="Không tải được cờ" description={error} />
      ) : flags === null ? (
        <p className="text-sm text-muted-foreground">Đang tải…</p>
      ) : flags.length === 0 ? (
        <EmptyState title="Bạn không có cờ đóng góp nào" />
      ) : (
        <ul className="space-y-2">
          {flags.map((f) => (
            <li key={f.id}>
              <Link
                to={`/student/flags/${f.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4 hover:bg-muted"
              >
                <span>
                  <span className="font-medium">{f.groupName}</span>
                  <span className="text-sm text-muted-foreground">
                    {' '}
                    · {formatDate(f.createdAt)}
                  </span>
                </span>
                <span className="flex items-center gap-2 text-sm">
                  {canAnswer(f.status) && (
                    <span className="font-medium text-warning-fg">Cần giải trình</span>
                  )}
                  <FlagBadge state="open" viewer="student" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
