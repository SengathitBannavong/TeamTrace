import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import {
  getGroupActivity,
  getGroupReport,
  getProjectReport,
  type GroupActivity,
  type GroupReport,
  type IndicatorCode,
  type FlagStatus,
  type ProjectReport,
} from '@/api/report';
import type { Sourced } from '@/api/missingApi';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { FlagBadge } from '@/components/FlagBadge';
import { IndicatorBar } from '@/components/IndicatorBar';
import { MockBanner } from '@/components/MockBanner';
import { Toaster } from '@/components/ui/sonner';
import { formatDate, formatTimestamp } from '@/lib/date';
import type { FlagState } from '@/lib/flag';
import {
  DEFAULT_FLAG_THRESHOLD,
  fillMissingActivityDays,
  groupLabelText,
  hasGroupAnalysis,
  INDICATOR_LABELS,
  isExcluded,
  maxActivity,
} from '@/lib/report';

const INDICATOR_ORDER: IndicatorCode[] = ['I1', 'I2', 'I3', 'I4', 'I5', 'I6'];
const FLAG_STATE: Record<FlagStatus, FlagState> = {
  OPEN: 'open',
  AWAITING_EXPLANATION: 'awaiting',
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
};

function missingDataText(data: GroupReport): string {
  if (data.missingData?.length) return data.missingData.join('; ');
  return 'Báo cáo chưa nêu cụ thể dữ liệu nào còn thiếu. Phân tích sử dụng Task (Complexity Points và trạng thái), hoạt động GitHub đã đồng bộ (commit, pull request, review) và Peer Review từ các vòng đã đóng. Kiểm tra các nguồn này rồi chạy phân tích lại.';
}

export function InstructorGroupPage() {
  const { projectId = '', groupId = '' } = useParams();
  const [report, setReport] = useState<{
    groupId: string;
    value: Sourced<GroupReport>;
  } | null>(null);
  const [activity, setActivity] = useState<{
    groupId: string;
    value: Sourced<GroupActivity>;
  } | null>(null);
  const [projectReport, setProjectReport] = useState<{
    projectId: string;
    value: Sourced<ProjectReport>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedGroupId, setLoadedGroupId] = useState<string | null>(null);
  const loading = loadedGroupId !== groupId;

  useEffect(() => {
    let active = true;
    void Promise.all([
      getGroupReport(groupId),
      getGroupActivity(groupId),
      getProjectReport(projectId),
    ])
      .then(([nextReport, nextActivity, nextProjectReport]) => {
        if (!active) return;
        setReport({ groupId, value: nextReport });
        setActivity({ groupId, value: nextActivity });
        setProjectReport({ projectId, value: nextProjectReport });
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message = err instanceof ApiError ? err.message : 'Không thể tải báo cáo Group.';
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (active) setLoadedGroupId(groupId);
      });
    return () => {
      active = false;
    };
  }, [groupId, projectId]);

  const currentReport = report?.groupId === groupId ? report.value : null;
  const currentActivity = activity?.groupId === groupId ? activity.value : null;
  const currentProjectReport = projectReport?.projectId === projectId ? projectReport.value : null;
  const data = currentReport?.data;
  const analysisRun = data?.analysisRun ?? currentProjectReport?.data.analysisRun ?? null;
  const hasAnalysis = hasGroupAnalysis(data?.analysisRun, currentProjectReport?.data.analysisRun);
  const days = currentActivity?.data.days ? fillMissingActivityDays(currentActivity.data.days) : [];
  const peak = maxActivity(days);
  const threshold = data?.flagThresholdK ?? DEFAULT_FLAG_THRESHOLD;

  return (
    <div className="space-y-4">
      <Toaster />
      <header>
        <Link
          to={`/instructor/projects/${projectId}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Tổng quan Project
        </Link>
        <h1 className="text-xl font-semibold">{data?.name ?? 'Group'}</h1>
        {data && (
          <p className="text-sm text-muted-foreground">
            {data.projectName ? `${data.projectName} · ` : ''}
            {groupLabelText(data.label)}
            {analysisRun && ` · Phân tích gần nhất: ${formatTimestamp(analysisRun.finishedAt)}`}
          </p>
        )}
      </header>

      {(currentReport?.isMock || currentActivity?.isMock || currentProjectReport?.isMock) && (
        <MockBanner />
      )}
      <AiNotice />

      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải báo cáo…</p>
      ) : error || !data ? (
        <EmptyState title="Không tải được báo cáo" description={error ?? undefined} />
      ) : (
        <>
          {!hasAnalysis && (
            <EmptyState title="Chưa có phân tích" description={missingDataText(data)} />
          )}
          {data.excludedIndicators.length > 0 && (
            <section className="rounded-lg border bg-muted/40 p-3">
              <h2 className="font-medium">Indicator bị loại khỏi phân tích</h2>
              <ul className="mt-2 space-y-1 text-sm text-secondary-foreground">
                {data.excludedIndicators.map((code) => (
                  <li key={code}>
                    <span className="font-medium">{code}</span>
                    {data.excludedIndicatorReasons?.[code]
                      ? ` — ${data.excludedIndicatorReasons[code]}`
                      : ' — Báo cáo không có lý do chi tiết.'}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data.missingData && data.missingData.length > 0 && analysisRun && (
            <section className="rounded-lg border border-warning-border bg-warning-bg p-3 text-sm text-warning-fg">
              <h2 className="font-medium">Dữ liệu còn thiếu</h2>
              <ul className="mt-1 list-inside list-disc">
                {data.missingData.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          )}
          <section className="space-y-3">
            <h2 className="font-semibold">So sánh Indicator của thành viên</h2>
            {data.members.length === 0 ? (
              <EmptyState title="Group chưa có thành viên" />
            ) : !hasAnalysis ? (
              <EmptyState
                title="Chưa có dữ liệu Indicator"
                description="Các giá trị sẽ xuất hiện sau khi phân tích thành công."
              />
            ) : (
              <ul className="grid gap-3 lg:grid-cols-2">
                {data.members.map((member) => (
                  <li key={member.memberId} className="rounded-xl border bg-card p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{member.name}</span>
                      <span className="flex flex-wrap items-center gap-2 text-sm">
                        {member.contributionScore !== null && (
                          <span className="font-mono">
                            Contribution Score {member.contributionScore.toFixed(2)}
                          </span>
                        )}
                        {member.flag && <FlagBadge state={FLAG_STATE[member.flag.status]} />}
                      </span>
                    </div>
                    {INDICATOR_ORDER.map((code) => {
                      const value = member.indicators[code];
                      if (isExcluded(data, code)) {
                        return (
                          <div key={code} className="flex flex-wrap gap-2 py-1 text-sm">
                            <span className="w-40 shrink-0">{INDICATOR_LABELS[code]}</span>
                            <span className="text-muted-foreground">Bị loại</span>
                          </div>
                        );
                      }
                      if (value === undefined || value === null) {
                        return (
                          <div key={code} className="flex flex-wrap gap-2 py-1 text-sm">
                            <span className="w-40 shrink-0">{INDICATOR_LABELS[code]}</span>
                            <span className="text-muted-foreground">Chưa có dữ liệu</span>
                          </div>
                        );
                      }
                      return (
                        <IndicatorBar
                          key={code}
                          label={INDICATOR_LABELS[code]}
                          value={value}
                          k={threshold}
                        />
                      );
                    })}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="font-semibold">Hoạt động theo ngày</h2>
            {days.length === 0 ? (
              <EmptyState title="Chưa có dữ liệu hoạt động theo ngày" />
            ) : (
              <div className="overflow-x-auto rounded-xl border bg-card p-4">
                <div
                  className="flex h-40 items-end gap-2"
                  style={{ minWidth: `${days.length * 32}px` }}
                  role="img"
                  aria-label="Biểu đồ hoạt động theo ngày, không hiển thị thời điểm commit"
                >
                  {days.map((day) => (
                    <div
                      key={day.date}
                      className="flex h-full w-7 shrink-0 flex-col items-center justify-end gap-1"
                      title={`${formatDate(day.date)}: ${day.commits} commit, ${day.tasksDone} Task hoàn thành, ${day.reviews} review`}
                    >
                      <div className="flex h-full w-full items-end gap-px">
                        <div
                          className="w-1/3 bg-chart-1"
                          style={{ height: `${(day.commits / peak) * 100}%` }}
                        />
                        <div
                          className="w-1/3 bg-chart-2"
                          style={{ height: `${(day.tasksDone / peak) * 100}%` }}
                        />
                        <div
                          className="w-1/3 bg-chart-3"
                          style={{ height: `${(day.reviews / peak) * 100}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        {formatDate(day.date)}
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
                    Task hoàn thành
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
