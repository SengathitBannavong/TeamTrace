import { useEffect, useState } from 'react';
import { ApiError } from '@/api/client';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { FlagRow } from '@/components/FlagRow';
import { loadPendingFlags, type PendingFlags } from '@/lib/pendingFlags';

export function InstructorPendingFlagsPage() {
  const [pending, setPending] = useState<PendingFlags | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadPendingFlags()
      .then((result) => active && setPending(result.filter(({ flags }) => flags.length > 0)))
      .catch((err: unknown) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách cờ.');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold">Cờ cần xem xét</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Các cờ chưa quyết định trong mọi Project đang hoạt động.
        </p>
      </header>
      <AiNotice />
      {error ? (
        <EmptyState title="Không tải được danh sách cờ" description={error} />
      ) : !pending ? (
        <p className="text-sm text-muted-foreground">Đang tải…</p>
      ) : pending.length === 0 ? (
        <EmptyState title="Không có cờ nào cần xem xét" />
      ) : (
        pending.map(({ project, flags }) => (
          <section key={project.id} className="space-y-2">
            <h2 className="font-semibold">
              {project.name}{' '}
              <span className="text-sm font-normal text-muted-foreground">({flags.length})</span>
            </h2>
            <ul className="space-y-2">
              {flags.map((flag) => (
                <FlagRow key={flag.id} flag={flag} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
