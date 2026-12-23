import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '@/api/client';
import { listMyFlags, type FlagRecord } from '@/api/flags';
import { projectApi } from '@/api/projects';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { FlagStatusBadge } from '@/components/FlagStatusBadge';
import { formatDate } from '@/lib/date';

export function StudentFlagsPage() {
  const [flags, setFlags] = useState<FlagRecord[] | null>(null);
  const [projectNames, setProjectNames] = useState(new Map<string, string>());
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
    // Only names the rows; without it they still show the Group.
    projectApi
      .listMine()
      .then((r) => active && setProjectNames(new Map(r.projects.map((p) => [p.id, p.name]))))
      .catch(() => undefined);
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
                className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-card p-4 text-sm hover:bg-muted sm:grid sm:grid-cols-[minmax(0,1fr)_6rem_12rem]"
              >
                <span className="w-full min-w-0">
                  <span className="block truncate text-base font-medium">
                    {projectNames.get(f.projectId) ?? f.groupName}
                  </span>
                  <span className="block truncate text-muted-foreground">{f.groupName}</span>
                </span>
                <span className="text-muted-foreground">{formatDate(f.createdAt)}</span>
                <span>
                  <FlagStatusBadge status={f.status} viewer="student" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
