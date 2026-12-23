import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { ApiError } from '@/api/client';
import { getGroupReport, type GroupReport } from '@/api/report';
import { DetailHeader } from '@/components/DetailHeader';
import { EmptyState } from '@/components/EmptyState';
import { IndicatorBar } from '@/components/IndicatorBar';
import { formatDate } from '@/lib/date';
import { leaderRows } from '@/lib/leaderView';

export function LeaderGroupIndicatorsPage() {
  const { groupId = '' } = useParams();
  const [report, setReport] = useState<GroupReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getGroupReport(groupId)
      .then((r) => active && setReport(r))
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof ApiError && err.status === 403
            ? 'Chỉ Group Leader mới xem được Indicator của cả Group.'
            : err instanceof ApiError
              ? err.message
              : 'Không thể tải Indicator của Group.',
        );
      });
    return () => {
      active = false;
    };
  }, [groupId]);

  return (
    <div className="space-y-4">
      <DetailHeader
        as="h2"
        title={`Indicator của ${report?.name ?? 'Group'}`}
        facts={
          report
            ? [
                { label: 'Thành viên', value: `${report.members.length} Student` },
                {
                  label: 'Phân tích gần nhất',
                  value: report.analysisRun && formatDate(report.analysisRun.finishedAt),
                },
              ]
            : []
        }
      >
        <p className="text-sm text-secondary-foreground">
          Chỉ gồm Indicator từ Task và Git (I1–I5). Contribution Score, cờ và Peer Review của thành
          viên khác chỉ giảng viên xem được.
        </p>
      </DetailHeader>
      {error ? (
        <EmptyState title="Không tải được Indicator" description={error} />
      ) : !report ? (
        <p className="text-sm text-muted-foreground">Đang tải…</p>
      ) : !report.analysisRun ? (
        <EmptyState
          title="Chưa có phân tích"
          description="Group chưa có kết quả phân tích. Indicator sẽ hiện sau lần phân tích đầu tiên."
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {leaderRows(report).map((member) => (
            <li key={member.memberId} className="rounded-xl border bg-card p-4">
              <p className="mb-2 font-medium">
                {member.name}
                {member.isLeader && (
                  <span className="ml-2 text-xs text-muted-foreground">Group Leader</span>
                )}
              </p>
              {member.indicators.map(({ key, label, value }) =>
                value === null ? (
                  <div key={key} className="flex items-center gap-3 py-1 text-sm">
                    <span className="w-40 shrink-0">{label}</span>
                    <span className="text-muted-foreground">chưa có dữ liệu</span>
                  </div>
                ) : (
                  <IndicatorBar key={key} label={label} value={value} k={report.flagThresholdK} />
                ),
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
