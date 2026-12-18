import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import {
  getGroupActivity,
  getGroupReport,
  type GroupActivity,
  type GroupReport,
} from '@/api/report';
import type { Sourced } from '@/api/missingApi';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { FlagBadge } from '@/components/FlagBadge';
import { IndicatorBar } from '@/components/IndicatorBar';
import { MockBanner } from '@/components/MockBanner';
import { Toaster } from '@/components/ui/sonner';
import { formatDate } from '@/lib/date';
import type { FlagState } from '@/lib/flag';
import { DEFAULT_K, groupLabelText, INDICATORS, isExcluded, maxActivity } from '@/lib/report';

const FLAG_STATE: Record<string, FlagState> = {
  OPEN: 'open',
  AWAITING_EXPLANATION: 'awaiting',
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
};

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

export function InstructorGroupPage() {
  const { projectId = '', groupId = '' } = useParams();
  const [report, setReport] = useState<Sourced<GroupReport> | null>(null);
  const [activity, setActivity] = useState<Sourced<GroupActivity> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void Promise.all([getGroupReport(groupId), getGroupActivity(groupId)])
      .then(([r, a]) => {
        if (!active) return;
        setReport(r);
        setActivity(a);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message = errorMessage(err, 'Không thể tải báo cáo Group.');
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [groupId]);

  const data = report?.data;
  const k = data?.flagThresholdK ?? DEFAULT_K;
  const days = activity?.data.days ?? [];
  const peak = maxActivity(days);

  return (
    <div className="space-y-4">
      <Toaster />
      <header>
        <Link
          to={`/instructor/projects/${data?.projectId ?? projectId}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Tổng quan Project
        </Link>
        <h1 className="text-xl font-semibold">{data?.name ?? 'Group'}</h1>
        {data && (
          <p className="text-sm text-muted-foreground">
            {groupLabelText(data.label)}
            {data.analysisRun &&
              ` · Phân tích gần nhất: ${formatDate(data.analysisRun.finishedAt)}`}
          </p>
        )}
      </header>

      {(report?.isMock || activity?.isMock) && <MockBanner />}
      <AiNotice />

      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải báo cáo…</p>
      ) : error || !data ? (
        <EmptyState title="Không tải được báo cáo" description={error ?? undefined} />
      ) : (
        <>
          {!data.analysisRun && (
            <EmptyState
              title="Chưa có phân tích"
              description={
                data.missingData?.length
                  ? `Dữ liệu còn thiếu: ${data.missingData.join('; ')}.`
                  : 'Group này chưa có kết quả phân tích. Hãy chạy phân tích ở trang Project.'
              }
            />
          )}
          {data.excludedIndicators.length > 0 && (
            <p className="text-sm text-secondary-foreground">
              Indicator bị loại: {data.excludedIndicators.join(', ')}
            </p>
          )}
          <section className="space-y-3">
            <h2 className="font-semibold">So sánh Indicator của thành viên</h2>
            {data.members.length === 0 ? (
              <EmptyState title="Group chưa có thành viên" />
            ) : (
              <ul className="grid gap-3 lg:grid-cols-2">
                {data.members.map((m) => (
                  <li key={m.memberId} className="rounded-xl border bg-card p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      {report?.isMock ? (
                        <span className="font-medium">{m.name}</span>
                      ) : (
                        <Link
                          to={`/instructor/projects/${data.projectId ?? projectId}/groups/${groupId}/members/${m.memberId}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {m.name}
                        </Link>
                      )}
                      <span className="flex items-center gap-2 text-sm">
                        {m.contributionScore !== null && (
                          <span className="font-mono">
                            Contribution Score {m.contributionScore.toFixed(2)}
                          </span>
                        )}
                        {m.flag && <FlagBadge state={FLAG_STATE[m.flag.status] ?? 'open'} />}
                      </span>
                    </div>
                    {INDICATORS.map(({ key, label }) => {
                      const value = m.indicators[key];
                      if (isExcluded(data, key) || value === undefined) {
                        return (
                          <div key={key} className="flex items-center gap-3 py-1 text-sm">
                            <span className="w-40 shrink-0">{label}</span>
                            <span className="text-muted-foreground">bị loại</span>
                          </div>
                        );
                      }
                      return <IndicatorBar key={key} label={label} value={value} k={k} />;
                    })}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="font-semibold">Hoạt động theo ngày</h2>
            {days.length === 0 ? (
              <EmptyState title="Chưa có hoạt động" />
            ) : (
              <div className="overflow-x-auto rounded-xl border bg-card p-4">
                <div className="flex h-40 items-end gap-2" style={{ minWidth: days.length * 28 }}>
                  {days.map((d) => (
                    <div
                      key={d.date}
                      className="flex h-full w-6 flex-col items-center justify-end gap-1"
                      title={`${formatDate(d.date)}: ${d.commits} commit, ${d.tasksDone} Task xong, ${d.reviews} review`}
                    >
                      <div className="flex h-full w-full items-end gap-px">
                        <div
                          className="w-1/3 bg-chart-1"
                          style={{ height: `${(d.commits / peak) * 100}%` }}
                        />
                        <div
                          className="w-1/3 bg-chart-2"
                          style={{ height: `${(d.tasksDone / peak) * 100}%` }}
                        />
                        <div
                          className="w-1/3 bg-chart-3"
                          style={{ height: `${(d.reviews / peak) * 100}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        {formatDate(d.date).slice(0, 5)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-4 text-xs text-secondary-foreground">
                  <span>
                    <i className="mr-1 inline-block size-2 bg-chart-1" />
                    Commit
                  </span>
                  <span>
                    <i className="mr-1 inline-block size-2 bg-chart-2" />
                    Task xong
                  </span>
                  <span>
                    <i className="mr-1 inline-block size-2 bg-chart-3" />
                    Review
                  </span>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
