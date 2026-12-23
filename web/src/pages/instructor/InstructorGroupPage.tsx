import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { gitApi } from '@/api/git';
import { groupApi, type ProjectGroup } from '@/api/groups';
import {
  getGroupActivity,
  getGroupReport,
  type GroupActivity,
  type GroupReport,
} from '@/api/report';
import { AiNotice } from '@/components/AiNotice';
import { DetailHeader } from '@/components/DetailHeader';
import { EmptyState } from '@/components/EmptyState';
import { GroupInfo, GroupInfoDialog } from '@/components/GroupInfo';
import { ActivityChart } from '@/components/ActivityChart';
import { FlagBadge } from '@/components/FlagBadge';
import { IndicatorBar } from '@/components/IndicatorBar';
import { StudentName } from '@/components/StudentName';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { formatDate } from '@/lib/date';
import {
  INDICATORS,
  flagState,
  isExcluded,
  countOpenFlags,
  groupLabelHint,
  groupLabelText,
  incompleteDataText,
} from '@/lib/report';
import { useProjectClosed } from '@/lib/useProjectClosed';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

export function InstructorGroupPage() {
  const { projectId = '', groupId = '' } = useParams();
  const [report, setReport] = useState<GroupReport | null>(null);
  const [activity, setActivity] = useState<GroupActivity | null>(null);
  const [unattributedRatio, setUnattributedRatio] = useState<number | null>(null);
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
    // Kept apart from the report: a Group without a repository answers 404 and has nothing to warn about.
    gitApi
      .getRepository(groupId)
      .then((repo) => active && setUnattributedRatio(repo.unattributedRatio))
      .catch(() => active && setUnattributedRatio(null));
    return () => {
      active = false;
    };
  }, [groupId]);

  const [info, setInfo] = useState<ProjectGroup | null>(null);
  const [editing, setEditing] = useState(false);
  const [infoKey, setInfoKey] = useState(0);
  useEffect(() => {
    let active = true;
    // The report works without it, so a failure only hides the topic.
    groupApi
      .list(projectId)
      .then(({ groups }) => active && setInfo(groups.find((g) => g.id === groupId) ?? null))
      .catch(() => active && setInfo(null));
    return () => {
      active = false;
    };
  }, [projectId, groupId, infoKey]);

  const data = report;
  const days = activity?.days ?? [];
  const incompleteData = incompleteDataText(unattributedRatio);
  const closed = useProjectClosed(projectId);
  const openFlags = data ? countOpenFlags(data) : 0;
  const leader = data?.members.find((m) => m.isLeader);

  return (
    <div className="space-y-4">
      <Toaster />
      <header>
        <Link
          to={`/instructor/projects/${data?.projectId ?? projectId}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {data?.projectName ?? 'Tổng quan Project'}
        </Link>
        <DetailHeader
          title={info?.name ?? data?.name ?? 'Group'}
          actions={
            data && (
              <>
                <Button asChild variant="outline" size="sm">
                  <Link to={`/groups/${groupId}/repository`}>Repository</Link>
                </Button>
                {!closed && info && (
                  <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                    Sửa thông tin
                  </Button>
                )}
                {!closed && (
                  <Button asChild size="sm">
                    <Link to={`/instructor/projects/${data.projectId}/feedback?group=${groupId}`}>
                      Gửi nhận xét
                    </Link>
                  </Button>
                )}
              </>
            )
          }
          facts={
            data
              ? [
                  {
                    label: 'Leader',
                    value: leader && <StudentName name={leader.name} code={leader.studentCode} />,
                  },
                  { label: 'Thành viên', value: `${data.members.length} Student` },
                  {
                    label: 'Contribution Flag',
                    value:
                      data.analysisRun &&
                      (openFlags > 0 ? (
                        <span className="text-warning-fg">{openFlags} cờ đang mở</span>
                      ) : (
                        'Không có cờ đang mở'
                      )),
                  },
                  {
                    label: 'Phân tích gần nhất',
                    value: data.analysisRun
                      ? formatDate(data.analysisRun.finishedAt)
                      : 'Chưa có phân tích',
                  },
                ]
              : []
          }
        >
          {info && <GroupInfo group={info} />}
        </DetailHeader>
      </header>

      {editing && info && (
        <GroupInfoDialog
          group={info}
          onClose={() => setEditing(false)}
          onSaved={() => setInfoKey((key) => key + 1)}
        />
      )}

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
              description="Group này chưa có kết quả phân tích. Hãy chạy phân tích ở trang Project."
            />
          )}
          {incompleteData && (
            <Alert>
              <AlertTitle>Dữ liệu chưa đầy đủ</AlertTitle>
              <AlertDescription>{incompleteData}</AlertDescription>
            </Alert>
          )}
          {data.label && (
            <Alert>
              <AlertTitle>{groupLabelText(data.label)}</AlertTitle>
              <AlertDescription>{groupLabelHint(data.label)}</AlertDescription>
            </Alert>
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
                      <span>
                        <Link
                          to={`/instructor/projects/${data.projectId}/groups/${groupId}/members/${m.memberId}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {m.name}
                        </Link>
                        <StudentName name="" code={m.studentCode} />
                      </span>
                      <span className="flex items-center gap-2 text-sm">
                        {m.contributionScore !== null && (
                          <span className="font-mono">
                            Contribution Score {m.contributionScore.toFixed(2)}
                          </span>
                        )}
                        {m.flag && <FlagBadge state={flagState(m.flag.status) ?? 'open'} />}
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
                      return (
                        <IndicatorBar
                          key={key}
                          label={label}
                          value={value}
                          k={data.flagThresholdK}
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
              <EmptyState title="Chưa có hoạt động" />
            ) : (
              <ActivityChart days={days} />
            )}
          </section>
        </>
      )}
    </div>
  );
}
