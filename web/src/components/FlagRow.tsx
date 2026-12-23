import { Link } from 'react-router';
import type { FlagRecord } from '@/api/flags';
import { FlagSourceTags } from '@/components/FlagSourceTags';
import { FlagStatusBadge } from '@/components/FlagStatusBadge';
import { formatDate } from '@/lib/date';

export function FlagRow({ flag }: { flag: FlagRecord }) {
  return (
    <li className="@container">
      {/* Fixed columns, so rows line up across lists; each cell names its column as some are absent. */}
      <Link
        to={`/instructor/projects/${flag.projectId}/flags/${flag.id}`}
        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-card p-4 text-sm text-muted-foreground hover:bg-muted @3xl:grid @3xl:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)_5.5rem_5.5rem_5.5rem_11rem]"
      >
        <span className="text-base font-medium text-foreground @3xl:truncate">
          {flag.studentName}
        </span>
        {flag.studentCode && (
          <span className="font-mono text-xs @3xl:col-start-2">{flag.studentCode}</span>
        )}
        <span className="min-w-0 truncate @3xl:col-start-3">{flag.groupName}</span>
        <FlagSourceTags source={flag.source} />
        <span className="@3xl:col-start-6">{formatDate(flag.createdAt)}</span>
        <span className="@3xl:col-start-7">
          <FlagStatusBadge status={flag.status} />
        </span>
      </Link>
    </li>
  );
}
