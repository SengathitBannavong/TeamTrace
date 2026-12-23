import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { groupApi } from '@/api/groups';
import { getProjectReport, getRun, runAnalysis, type ProjectReport } from '@/api/report';
import { AiNotice } from '@/components/AiNotice';
import { EmptyState } from '@/components/EmptyState';
import { StatCard } from '@/components/StatCard';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/date';
import { nameWithCode } from '@/lib/grouping';
import {
  analysisModeText,
  countOpenFlags,
  groupLabelText,
  isRunFinished,
  openFlagMembers,
} from '@/lib/report';
import { useProject } from './InstructorProjectLayout';

const POLL_MS = 2000;

export function InstructorProjectPage() {
  const { project, closed } = useProject();
  const projectId = project.id;
  const [report, setReport] = useState<ProjectReport | null>(null);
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

  // An extra detail only: the report still shows when it cannot be read.
  const [ungrouped, setUngrouped] = useState<number | null>(null);
  const [topics, setTopics] = useState<Record<string, string | null | undefined>>({});
  useEffect(() => {
    let active = true;
    groupApi
      .list(projectId)
      .then((r) => {
        if (!active) return;
        setUngrouped(r.ungrouped?.length ?? null);
        setTopics(Object.fromEntries(r.groups.map((g) => [g.id, g.topic])));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [projectId]);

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

  const data = report;
  const run = data?.analysisRun ?? null;
  const groups = data?.groups ?? [];
  const students = groups.reduce((n, g) => n + g.members.length, 0);
  const openFlags = groups.reduce((n, g) => n + countOpenFlags(g), 0);
  const flaggedGroups = groups.filter((g) => countOpenFlags(g) > 0).length;
  const mode = run && analysisModeText(run.mode);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <AiNotice />
        </div>
        {!closed && (
          <Button onClick={() => void reanalyze()} disabled={running || loading}>
            {running ? 'Đang phân tích…' : 'Phân tích lại'}
          </Button>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải báo cáo…</p>
      ) : error && !data ? (
        <EmptyState title="Không tải được báo cáo" description={error} />
      ) : (
        <>
          <section
            aria-label="Số liệu Project"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            <StatCard
              label="Group"
              value={groups.length}
              hint={`${project.minGroupSize}–${project.maxGroupSize} Student mỗi Group`}
            />
            <StatCard
              label="Student trong Group"
              value={students}
              hint={ungrouped === null ? '' : `${ungrouped} Student chưa có Group`}
            />
            <StatCard
              label="Contribution Flag đang mở"
              value={run ? openFlags : '—'}
              hint={run ? `Ở ${flaggedGroups}/${groups.length} Group` : 'Chưa có phân tích'}
              highlight={openFlags > 0}
            />
            <StatCard
              label="Phân tích gần nhất"
              value={run ? <span className="text-xl">{formatDate(run.finishedAt)}</span> : '—'}
              hint={
                mode
                  ? `${mode.value}${mode.hint && ` · ${mode.hint}`} · Ngưỡng ${data?.flagThresholdK}`
                  : 'Chưa có phân tích'
              }
            />
          </section>

          {!run && (
            <EmptyState
              title="Chưa có phân tích"
              description='Chưa có lần phân tích thành công nào. Cần Task hoàn thành, commit từ repository của Group hoặc đợt Peer Review đã đóng, rồi bấm "Phân tích lại".'
            />
          )}

          <h2 className="font-semibold">Các Group</h2>
          {groups.length === 0 ? (
            <EmptyState title="Project chưa có Group" />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {groups.map((g) => {
                const flagged = openFlagMembers(g);
                const leader = g.members.find((m) => m.isLeader);
                return (
                  <li key={g.groupId}>
                    <Link
                      to={`/instructor/projects/${projectId}/groups/${g.groupId}`}
                      className="block h-full space-y-1 rounded-xl border bg-card p-4 text-sm wrap-anywhere hover:bg-muted"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-base font-semibold">{g.name}</h3>
                        {g.label && (
                          <span className="rounded-full border px-2.5 py-0.5 text-xs text-secondary-foreground">
                            {groupLabelText(g.label)}
                          </span>
                        )}
                      </div>
                      {topics[g.groupId] && <p>{topics[g.groupId]}</p>}
                      <p className="text-muted-foreground">
                        {g.members.length} Student{leader && ` · Leader: ${nameWithCode(leader)}`}
                      </p>
                      {flagged.length > 0 ? (
                        <p className="font-medium text-warning-fg">
                          {flagged.length} cờ đang mở: {flagged.map(nameWithCode).join(', ')}
                        </p>
                      ) : (
                        run && <p className="text-muted-foreground">Không có cờ đang mở</p>
                      )}
                      {g.excludedIndicators.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          Chưa có dữ liệu, không tính: {g.excludedIndicators.join(', ')}
                        </p>
                      )}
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
