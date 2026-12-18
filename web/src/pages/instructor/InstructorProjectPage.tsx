import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { getProjectReport, getRun, runAnalysis, type ProjectReport } from '@/api/report';
import type { Sourced } from '@/api/missingApi';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { MockBanner } from '@/components/MockBanner';
import { StatCard } from '@/components/StatCard';
import { Toaster } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/date';
import { countOpenFlags, groupLabelText, isRunFinished } from '@/lib/report';

const POLL_MS = 2000;

export function InstructorProjectPage() {
  const { projectId = '' } = useParams();
  const [report, setReport] = useState<Sourced<ProjectReport> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);

  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    getProjectReport(projectId)
      .then((result) => {
        if (!active) return;
        setReport(result);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message = err instanceof ApiError ? err.message : 'Không thể tải báo cáo Project.';
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, reloadTick]);

  useEffect(() => stopPolling, [stopPolling]);

  async function reanalyze() {
    setRunning(true);
    try {
      const { analysisRunId } = await runAnalysis(projectId);
      timer.current = setInterval(() => {
        void getRun(analysisRunId)
          .then((run) => {
            if (!isRunFinished(run.status)) return;
            stopPolling();
            setRunning(false);
            if (run.status === 'FAILED') toast.error('Phân tích thất bại.');
            else toast.success('Đã phân tích xong.');
            setReloadTick((t) => t + 1);
          })
          .catch((err: unknown) => {
            stopPolling();
            setRunning(false);
            toast.error(err instanceof ApiError ? err.message : 'Không thể kiểm tra phân tích.');
          });
      }, POLL_MS);
    } catch (err) {
      setRunning(false);
      if (err instanceof ApiError && err.status === 409 && err.code === 'ALREADY_RUNNING') {
        toast.error('Project này đang được phân tích, vui lòng đợi.');
      } else {
        toast.error(err instanceof ApiError ? err.message : 'Không thể bắt đầu phân tích.');
      }
    }
  }

  const data = report?.data;
  const run = data?.analysisRun ?? null;

  return (
    <div className="space-y-4">
      <Toaster />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/instructor" className="text-sm text-muted-foreground hover:underline">
            ← Dashboard
          </Link>
          <h1 className="text-xl font-semibold">Tổng quan Project</h1>
          <p className="text-sm text-muted-foreground">
            {run ? `Phân tích gần nhất: ${formatDate(run.finishedAt)}` : 'Chưa có phân tích'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to={`/instructor/projects/${projectId}/flags`}>Contribution Flag</Link>
          </Button>
          <Button onClick={() => void reanalyze()} disabled={running || loading}>
            {running ? 'Đang phân tích…' : 'Phân tích lại'}
          </Button>
        </div>
      </header>

      {report?.isMock && <MockBanner />}
      <AiNotice />

      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải báo cáo…</p>
      ) : error && !data ? (
        <EmptyState title="Không tải được báo cáo" description={error} />
      ) : data && !run ? (
        <EmptyState
          title="Chưa có phân tích"
          description={
            data.missingData?.length
              ? `Dữ liệu còn thiếu: ${data.missingData.join('; ')}.`
              : 'Chưa có lần phân tích thành công nào. Cần Task hoàn thành, commit từ repository của Group hoặc đợt Peer Review đã đóng, rồi bấm "Phân tích lại".'
          }
        />
      ) : data && data.groups.length === 0 ? (
        <EmptyState title="Project chưa có Group" />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data?.groups.map((g) => {
            const flags = countOpenFlags(g);
            return (
              <li key={g.groupId}>
                <Link
                  to={`/instructor/projects/${projectId}/groups/${g.groupId}`}
                  className="block space-y-2 rounded-xl border bg-card p-4 hover:bg-muted"
                >
                  <h2 className="font-semibold">{g.name}</h2>
                  <p className="text-sm text-secondary-foreground">{groupLabelText(g.label)}</p>
                  <StatCard label="Contribution Flag đang mở" value={flags} highlight={flags > 0} />
                  <p className="text-xs text-muted-foreground">
                    Indicator bị loại:{' '}
                    {g.excludedIndicators.length ? g.excludedIndicators.join(', ') : 'không có'}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
