import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { getAnalysisRun, getProjectReport, runAnalysis, type ProjectReport } from '@/api/report';
import type { Sourced } from '@/api/missingApi';
import { ApiError } from '@/api/client';
import { projectApi, type StudentProject } from '@/api/projects';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { MockBanner } from '@/components/MockBanner';
import { StatCard } from '@/components/StatCard';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { formatTimestamp } from '@/lib/date';
import { countOpenFlags, groupLabelText } from '@/lib/report';

const POLL_INTERVAL_MS = 2000;

function missingDataText(missingData?: string[]): string {
  if (missingData?.length) return missingData.join('; ');
  return 'Báo cáo chưa nêu cụ thể dữ liệu nào còn thiếu. Phân tích sử dụng Task (Complexity Points và trạng thái), hoạt động GitHub đã đồng bộ (commit, pull request, review) và Peer Review từ các vòng đã đóng. Kiểm tra các nguồn này rồi chạy phân tích lại.';
}

export function InstructorProjectPage() {
  const { projectId = '' } = useParams();
  const [report, setReport] = useState<{
    requestKey: string;
    value: Sourced<ProjectReport>;
  } | null>(null);
  const [project, setProject] = useState<{
    requestKey: string;
    value: StudentProject | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedRequestKey, setLoadedRequestKey] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const requestKey = `${projectId}:${reloadTick}`;

  const stopPolling = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopPolling();
    };
  }, [stopPolling]);

  useEffect(() => {
    let active = true;
    void Promise.all([getProjectReport(projectId), projectApi.listMine()])
      .then(([nextReport, { projects }]) => {
        if (!active) return;
        setReport({ requestKey, value: nextReport });
        setProject({
          requestKey,
          value: projects.find((item) => item.id === projectId) ?? null,
        });
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Không thể tải báo cáo Project.');
      })
      .finally(() => {
        if (active) setLoadedRequestKey(requestKey);
      });
    return () => {
      active = false;
    };
  }, [projectId, reloadTick, requestKey]);

  async function reanalyze() {
    setRunning(true);
    try {
      const { analysisRunId } = await runAnalysis(projectId);
      const poll = async () => {
        try {
          const run = await getAnalysisRun(analysisRunId);
          if (!mounted.current) return;
          if (run.status === 'RUNNING') {
            timer.current = setTimeout(() => void poll(), POLL_INTERVAL_MS);
            return;
          }
          setRunning(false);
          if (run.status === 'FAILED') toast.error('Phân tích thất bại.');
          else {
            toast.success('Đã phân tích xong.');
            setReloadTick((tick) => tick + 1);
          }
        } catch (err) {
          if (!mounted.current) return;
          setRunning(false);
          toast.error(
            err instanceof ApiError ? err.message : 'Không thể kiểm tra trạng thái phân tích.',
          );
        }
      };
      void poll();
    } catch (err) {
      setRunning(false);
      if (err instanceof ApiError && err.status === 409 && err.code === 'ALREADY_RUNNING') {
        toast.error('Project này đang được phân tích, vui lòng đợi.');
      } else {
        toast.error(err instanceof ApiError ? err.message : 'Không thể bắt đầu phân tích.');
      }
    }
  }

  const currentReport = report?.requestKey === requestKey ? report.value : null;
  const currentProject = project?.requestKey === requestKey ? project.value : null;
  const data = currentReport?.data;
  const analysisRun = data?.analysisRun ?? null;
  const projectName = data?.projectName ?? currentProject?.name ?? 'Project';
  const loading = loadedRequestKey !== requestKey;

  return (
    <div className="space-y-4">
      <Toaster />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/instructor" className="text-sm text-muted-foreground hover:underline">
            ← Dashboard
          </Link>
          <h1 className="text-xl font-semibold">{projectName}</h1>
          {currentProject && (
            <p className="text-sm text-muted-foreground">
              {currentProject.startDate} – {currentProject.endDate} ·{' '}
              {currentProject.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đã đóng'}
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            {analysisRun
              ? `Phân tích gần nhất: ${formatTimestamp(analysisRun.finishedAt)}`
              : 'Chưa có phân tích'}
          </p>
        </div>
        <Button onClick={() => void reanalyze()} disabled={running || loading || !projectId}>
          {running ? 'Đang phân tích…' : 'Phân tích lại'}
        </Button>
      </header>

      {currentReport?.isMock && <MockBanner />}
      <AiNotice />

      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải báo cáo…</p>
      ) : error && !data ? (
        <EmptyState title="Không tải được báo cáo" description={error} />
      ) : !data ? (
        <EmptyState title="Không có dữ liệu báo cáo" description={error ?? undefined} />
      ) : (
        <>
          {!analysisRun && (
            <EmptyState title="Chưa có phân tích" description={missingDataText(data.missingData)} />
          )}
          {data.groups.length === 0 ? (
            <EmptyState title="Project chưa có Group" />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.groups.map((group) => {
                const flags = countOpenFlags(group);
                return (
                  <li key={group.groupId}>
                    <Link
                      to={`/instructor/projects/${projectId}/groups/${group.groupId}`}
                      className="block space-y-3 rounded-xl border bg-card p-4 hover:bg-muted"
                    >
                      <div>
                        <h2 className="font-semibold">{group.name}</h2>
                        <p className="text-sm text-secondary-foreground">
                          {groupLabelText(group.label)}
                        </p>
                      </div>
                      <StatCard
                        label="Contribution Flag cần xem xét"
                        value={flags}
                        highlight={flags > 0}
                      />
                      <p className="text-xs text-muted-foreground">
                        Indicator bị loại:{' '}
                        {group.excludedIndicators.length
                          ? group.excludedIndicators.join(', ')
                          : 'không có'}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
