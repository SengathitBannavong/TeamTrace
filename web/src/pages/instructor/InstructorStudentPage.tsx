import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '@/api/client';
import {
  getMemberReport,
  type IndicatorKey,
  type MemberFlag,
  type MemberReport,
  type ReceivedPeerReview,
} from '@/api/report';
import { AiNotice } from '@/components/AiNotice';
import { DetailHeader } from '@/components/DetailHeader';
import { FlagExplanation } from '@/components/FlagExplanation';
import { EmptyState } from '@/components/EmptyState';
import { FlagBadge } from '@/components/FlagBadge';
import { IndicatorBar } from '@/components/IndicatorBar';
import { StudentName } from '@/components/StudentName';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/date';
import {
  flagState,
  groupLabelText,
  indicatorSource,
  INDICATORS,
  isDoneOnTime,
  isExcluded,
  shortSha,
  tasksForIndicator,
} from '@/lib/report';
import { useProjectClosed } from '@/lib/useProjectClosed';

const DECISION_LABEL: Record<string, string> = {
  CONFIRMED: 'Xác nhận Free-rider',
  REJECTED: 'Bác bỏ',
  AWAITING_EXPLANATION: 'Yêu cầu giải trình',
  OPEN: 'Mở lại',
};

export function InstructorStudentPage() {
  const { projectId = '', groupId = '', memberId = '' } = useParams();
  const [report, setReport] = useState<MemberReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<IndicatorKey | null>(null);
  const closed = useProjectClosed(projectId);

  useEffect(() => {
    let active = true;
    getMemberReport(groupId, memberId)
      .then((r) => {
        if (active) setReport(r);
      })
      .catch((err: unknown) => {
        if (active)
          setError(err instanceof ApiError ? err.message : 'Không thể tải báo cáo Student.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [groupId, memberId]);

  const student = report?.student;
  const openFlag = report?.flags.find(
    (f) => f.status === 'OPEN' || f.status === 'AWAITING_EXPLANATION',
  );

  return (
    <div className="space-y-4">
      <header>
        <Link
          to={`/instructor/projects/${student?.projectId ?? projectId}/groups/${groupId}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {student?.groupName ?? 'Group'}
        </Link>
        <DetailHeader
          title={student?.name ?? 'Student'}
          actions={
            student?.status === 'ACTIVE' &&
            !closed && (
              <Button asChild size="sm">
                <Link
                  to={`/instructor/projects/${student.projectId}/feedback?group=${groupId}&student=${student.userId}`}
                >
                  Gửi nhận xét riêng
                </Link>
              </Button>
            )
          }
          facts={
            student
              ? [
                  {
                    label: 'MSSV',
                    value: student.studentCode ? (
                      <span className="font-mono">{student.studentCode}</span>
                    ) : (
                      'Chưa có'
                    ),
                  },
                  { label: 'Email', value: student.email },
                  { label: 'Group', value: student.groupName },
                  { label: 'Vai trò', value: student.isLeader ? 'Group Leader' : 'Thành viên' },
                  {
                    label: 'Contribution Flag',
                    value:
                      report.analysisRun &&
                      (openFlag ? (
                        <FlagBadge state={flagState(openFlag.status) ?? 'open'} />
                      ) : (
                        'Không có cờ đang mở'
                      )),
                  },
                  { label: 'Tham gia Group', value: formatDate(student.joinedAt) },
                  { label: 'Rời Group', value: student.leftAt && formatDate(student.leftAt) },
                ]
              : []
          }
        />
      </header>

      <AiNotice />

      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải báo cáo…</p>
      ) : error || !report ? (
        <EmptyState title="Không tải được báo cáo" description={error ?? undefined} />
      ) : (
        <>
          <section className="space-y-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold">Contribution Score và Indicator</h2>
              {report.analysisRun && (
                <span className="text-sm text-muted-foreground">
                  {groupLabelText(report.groupLabel)} · Phân tích gần nhất:{' '}
                  {formatDate(report.analysisRun.finishedAt)}
                </span>
              )}
            </div>
            {!report.analysisRun ? (
              <EmptyState
                title="Chưa có phân tích"
                description="Project chưa có kết quả phân tích. Dữ liệu gốc bên dưới vẫn xem được."
              />
            ) : (
              <p className="font-mono text-lg">
                Contribution Score{' '}
                {report.contributionScore === null ? '—' : report.contributionScore.toFixed(2)}
                <span className="ml-2 font-sans text-sm text-muted-foreground">
                  (1.00 = Fair Share)
                </span>
              </p>
            )}
            <ul>
              {INDICATORS.map(({ key, label }) => {
                const value = report.indicators[key];
                const excluded = isExcluded(report, key) || value === undefined;
                return (
                  <li key={key} className="border-b py-1 last:border-b-0">
                    <div className="flex items-center gap-3">
                      <div className="flex-1">
                        {excluded ? (
                          <div className="flex items-center gap-3 py-1 text-sm">
                            <span className="w-40 shrink-0">{label}</span>
                            <span className="text-muted-foreground">
                              {report.analysisRun ? 'bị loại' : 'chưa có'}
                            </span>
                          </div>
                        ) : (
                          <IndicatorBar label={label} value={value} k={report.flagThresholdK} />
                        )}
                      </div>
                      <button
                        type="button"
                        className="shrink-0 text-sm text-primary hover:underline"
                        aria-expanded={open === key}
                        onClick={() => setOpen(open === key ? null : key)}
                      >
                        {open === key ? 'Ẩn dữ liệu gốc' : 'Dữ liệu gốc'}
                      </button>
                    </div>
                    {open === key && <IndicatorSourceList indicator={key} report={report} />}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-semibold">Contribution Flag</h2>
            {report.flags.length === 0 ? (
              <EmptyState title="Không có cờ" />
            ) : (
              <ul className="space-y-3">
                {report.flags.map((f) => (
                  <FlagItem
                    key={f.id}
                    flag={f}
                    projectId={report.student.projectId}
                    mode={report.analysisRun?.mode}
                  />
                ))}
              </ul>
            )}
          </section>

          {report.peerReviews !== null && (
            <section id="peer-reviews" className="space-y-3">
              <h2 className="font-semibold">Peer Review nhận được</h2>
              {report.peerReviews.length === 0 ? (
                <EmptyState title="Chưa có Peer Review từ vòng đã đóng" />
              ) : (
                <PeerReviewList reviews={report.peerReviews} />
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function FlagItem({
  flag,
  projectId,
  mode,
}: {
  flag: MemberFlag;
  projectId: string;
  mode?: string;
}) {
  const state = flagState(flag.status);
  return (
    <li className="space-y-2 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {state ? (
          <FlagBadge state={state} />
        ) : (
          <span className="rounded-full border px-2.5 py-0.5 text-xs text-secondary-foreground">
            Hệ thống tự đóng
          </span>
        )}
        <span className="text-muted-foreground">Tạo ngày {formatDate(flag.createdAt)}</span>
        <Link
          to={`/instructor/projects/${projectId}/flags/${flag.id}`}
          className="ml-auto text-primary hover:underline"
        >
          Xem xét cờ →
        </Link>
      </div>
      <FlagExplanation text={flag.explanation} mode={mode} />
      {flag.decision && (
        <p className="text-sm wrap-anywhere text-secondary-foreground">
          {DECISION_LABEL[flag.decision.status] ?? flag.decision.status}
          {flag.decision.actorName && ` bởi ${flag.decision.actorName}`} ngày{' '}
          {formatDate(flag.decision.occurredAt)}
          {flag.decision.reason && `: ${flag.decision.reason}`}
        </p>
      )}
    </li>
  );
}

function PeerReviewList({ reviews }: { reviews: ReceivedPeerReview[] }) {
  return (
    <ul className="space-y-2">
      {reviews.map((r) => (
        <li key={`${r.roundId}-${r.reviewerMemberId}`} className="rounded-xl border bg-card p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-medium">
              <StudentName name={r.reviewerName} code={r.reviewerCode} />
            </span>
            <span className="text-muted-foreground">
              {r.score}/5 · Vòng đóng ngày {formatDate(r.roundClosedAt)}
            </span>
          </div>
          <p className="mt-1 text-sm wrap-anywhere">{r.comment}</p>
        </li>
      ))}
    </ul>
  );
}

function IndicatorSourceList({
  indicator,
  report,
}: {
  indicator: IndicatorKey;
  report: MemberReport;
}) {
  const { tasks, commits, reviews } = report.sources;
  const box = 'my-2 rounded-lg bg-muted/50 p-3 text-sm';

  switch (indicatorSource(indicator)) {
    case 'tasks': {
      const rows = tasksForIndicator(indicator, tasks, new Date());
      if (rows.length === 0) return <p className={box}>Không có Task nào.</p>;
      return (
        <div className={box}>
          <ul className="space-y-1">
            {rows.map((t) => (
              <li key={t.id} className="flex flex-wrap justify-between gap-2">
                <span>
                  {t.title}{' '}
                  <span className="text-muted-foreground">· {t.complexityPoints} điểm</span>
                </span>
                <span className="text-muted-foreground">
                  Hạn {formatDate(t.deadline)} ·{' '}
                  {t.doneAt
                    ? `Xong ${formatDate(t.doneAt)}${isDoneOnTime(t) ? '' : ' (trễ hạn)'}`
                    : 'Quá hạn, chưa xong'}
                </span>
              </li>
            ))}
          </ul>
          <Link
            to={`/groups/${report.student.groupId}/tasks`}
            className="mt-2 inline-block text-primary hover:underline"
          >
            Mở bảng Task của Group
          </Link>
        </div>
      );
    }
    case 'commits':
      if (commits.length === 0) return <p className={box}>Không có commit nào.</p>;
      return (
        <ul className={`${box} space-y-1`}>
          {commits.map((c) => (
            <li key={c.sha} className="flex justify-between gap-2">
              <a
                href={c.url}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-primary hover:underline"
              >
                {shortSha(c.sha)}
              </a>
              <span className="text-muted-foreground">
                {formatDate(c.day)} · {c.linesChanged} dòng
              </span>
            </li>
          ))}
        </ul>
      );
    case 'reviews':
      if (reviews.length === 0) return <p className={box}>Không có review PR nào.</p>;
      return (
        <ul className={`${box} space-y-1`}>
          {reviews.map((r, i) => (
            <li key={`${r.prNumber}-${i}`} className="flex justify-between gap-2">
              <a
                href={r.url}
                target="_blank"
                rel="noreferrer"
                className="text-primary hover:underline"
              >
                PR #{r.prNumber}
              </a>
              <span className="text-muted-foreground">{formatDate(r.day)}</span>
            </li>
          ))}
        </ul>
      );
    case 'peerReviews':
      return (
        <p className={box}>
          {report.peerReviews === null ? (
            'Peer Review là ẩn danh với người được đánh giá.'
          ) : (
            <a href="#peer-reviews" className="text-primary hover:underline">
              Xem {report.peerReviews.length} Peer Review bên dưới
            </a>
          )}
        </p>
      );
  }
}
