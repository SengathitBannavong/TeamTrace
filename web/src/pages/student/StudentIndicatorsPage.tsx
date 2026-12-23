import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router';
import { ApiError } from '@/api/client';
import { getMemberReport, getMyReports, type MemberReport, type MyReport } from '@/api/report';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { FlagStatusBadge } from '@/components/FlagStatusBadge';
import { IndicatorBar } from '@/components/IndicatorBar';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/date';
import { canAnswer } from '@/lib/flagExplanation';
import { indicatorRows, openFlags, scoreMeaning, scoreText } from '@/lib/myIndicators';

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
      <header>
        <h1 className="text-xl font-semibold">Chỉ số của tôi</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Phần đóng góp của bạn so với trung bình của Group. 1.00 là bằng trung bình.
        </p>
      </header>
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
        <div className="space-y-3">
          {loaded.map((item, i) => (
            <MyGroupIndicators key={item.membership.memberId} {...item} open={i === 0} />
          ))}
        </div>
      )}
    </div>
  );
}

function MyGroupIndicators({ membership, report, open }: Loaded & { open: boolean }) {
  const flags = openFlags(report);
  const score = report.analysisRun && report.contributionScore;
  return (
    <details open={open} className="group rounded-xl border bg-card">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-6 gap-y-2 rounded-xl p-4 hover:bg-muted sm:flex-nowrap [&::-webkit-details-marker]:hidden">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          <h2 className="font-semibold wrap-anywhere">{membership.projectName}</h2>
          <p className="text-sm text-muted-foreground">
            {membership.groupName} · {membership.isLeader ? 'Group Leader' : 'Thành viên'}
          </p>
        </div>
        {flags.map((flag) => (
          <FlagStatusBadge key={flag.id} status={flag.status} viewer="student" />
        ))}
        {typeof score === 'number' ? (
          <div className="ml-auto text-right">
            <p className="text-2xl leading-tight font-semibold tabular-nums">{scoreText(report)}</p>
            <p className="text-xs text-muted-foreground">{scoreMeaning(score)}</p>
          </div>
        ) : (
          <p className="ml-auto text-sm text-muted-foreground">{scoreText(report)}</p>
        )}
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>

      <div className="space-y-4 border-t p-4">
        {!report.analysisRun ? (
          <p className="text-sm text-muted-foreground">
            Chỉ số sẽ hiện sau lần phân tích đầu tiên của Project.
          </p>
        ) : (
          <>
            <ul className="max-w-3xl">
              {indicatorRows(report).map((row) => (
                <li key={row.key}>
                  {row.kind === 'value' ? (
                    <IndicatorBar label={row.label} value={row.value} k={report.flagThresholdK} />
                  ) : (
                    <div className="flex items-center gap-3 py-1 text-sm">
                      <span className="w-40 shrink-0">{row.label}</span>
                      <span className="text-muted-foreground">
                        không tính, cả Group chưa có dữ liệu
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Vạch đậm: 1.00, trung bình của Group. Vạch đứt: {report.flagThresholdK.toFixed(2)},
              dưới mức này thanh có màu cam. Phân tích ngày{' '}
              {formatDate(report.analysisRun.finishedAt)}.
            </p>
          </>
        )}
        {(flags.length > 0 || membership.isLeader) && (
          <div className="flex flex-wrap gap-2">
            {flags.map((flag) => (
              <Button key={flag.id} asChild variant="outline" size="sm">
                <Link to={`/student/flags/${flag.id}`}>
                  {canAnswer(flag.status) ? 'Giải trình cờ' : 'Vì sao có cờ này?'}
                </Link>
              </Button>
            ))}
            {membership.isLeader && (
              <Button asChild variant="outline" size="sm">
                <Link to={`/student/groups/${membership.groupId}/indicators`}>
                  Indicator của cả Group
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
