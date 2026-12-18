import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '@/api/client';
import { getMemberReport, getMyReports, type MemberReport, type MyReport } from '@/api/report';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { FlagBadge } from '@/components/FlagBadge';
import { IndicatorBar } from '@/components/IndicatorBar';
import { formatDate } from '@/lib/date';
import { indicatorRows, openFlags, scoreText } from '@/lib/myIndicators';

type Loaded = { membership: MyReport; report: MemberReport };

export function StudentIndicatorsPage() {
  const [loaded, setLoaded] = useState<Loaded[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getMyReports()
      .then(({ reports }) =>
        Promise.all(
          reports.map(async (membership) => ({
            membership,
            report: await getMemberReport(membership.groupId, membership.memberId),
          })),
        ),
      )
      .then((result) => active && setLoaded(result))
      .catch((err: unknown) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Không thể tải chỉ số.');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Chỉ số của tôi</h1>
      <AiNotice />
      {error ? (
        <EmptyState title="Không tải được chỉ số" description={error} />
      ) : !loaded ? (
        <p className="text-sm text-muted-foreground">Đang tải…</p>
      ) : loaded.length === 0 ? (
        <EmptyState
          title="Bạn chưa ở Group nào"
          description="Chỉ số được tính cho thành viên của một Group trong Project."
        />
      ) : (
        loaded.map(({ membership, report }) => (
          <MyGroupIndicators key={membership.memberId} membership={membership} report={report} />
        ))
      )}
    </div>
  );
}

function MyGroupIndicators({ membership, report }: Loaded) {
  const flags = openFlags(report);
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">
          {membership.projectName} · {membership.groupName}
        </h2>
        {report.analysisRun && (
          <span className="text-sm text-muted-foreground">
            Phân tích gần nhất: {formatDate(report.analysisRun.finishedAt)}
          </span>
        )}
      </header>

      {membership.isLeader && (
        <Link
          to={`/student/groups/${membership.groupId}/indicators`}
          className="inline-block text-sm text-primary hover:underline"
        >
          Group Leader: xem Indicator Task và Git của cả Group
        </Link>
      )}

      <p className="font-mono text-lg">
        Contribution Score {scoreText(report)}
        <span className="ml-2 font-sans text-sm text-muted-foreground">(1.00 = Fair Share)</span>
      </p>

      <ul>
        {indicatorRows(report).map((row) => (
          <li key={row.key} className="border-b py-1 last:border-b-0">
            {row.kind === 'value' ? (
              <IndicatorBar label={row.label} value={row.value} k={report.flagThresholdK} />
            ) : (
              <div className="flex items-center gap-3 py-1 text-sm">
                <span className="w-40 shrink-0">{row.label}</span>
                <span className="text-muted-foreground">
                  {row.kind === 'excluded' ? 'bị loại vì cả Group chưa có dữ liệu' : 'chưa có'}
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Contribution Flag</h3>
        {flags.length === 0 ? (
          <p className="text-sm text-muted-foreground">Không có cờ nào đang chờ xem xét.</p>
        ) : (
          <ul className="space-y-2">
            {flags.map((flag) => (
              <li key={flag.id} className="space-y-1 rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <FlagBadge state="open" viewer="student" />
                  <span className="text-muted-foreground">
                    Tạo ngày {formatDate(flag.createdAt)}
                  </span>
                </div>
                <p>
                  Cờ này là yêu cầu giảng viên xem xét, không phải kết luận. Lý do:{' '}
                  {flag.explanation}
                </p>
                <Link to={`/student/flags/${flag.id}`} className="text-primary hover:underline">
                  Xem chi tiết và giải trình
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
