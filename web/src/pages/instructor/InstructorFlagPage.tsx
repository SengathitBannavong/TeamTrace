import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import {
  decideFlag,
  getFlag,
  getFlagExplanation,
  type FlagDecision,
  type FlagDetail,
  type FlagIndicatorExplanation,
} from '@/api/flags';
import { projectApi } from '@/api/projects';
import { getGroupReport } from '@/api/report';
import { AiNotice } from '@/components/AiNotice';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FlagExplanation } from '@/components/FlagExplanation';
import { DetailHeader } from '@/components/DetailHeader';
import { EmptyState } from '@/components/EmptyState';
import { FlagStatusBadge } from '@/components/FlagStatusBadge';
import { IndicatorBar } from '@/components/IndicatorBar';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/date';
import {
  availableActions,
  DECISION_LABEL,
  decisionErrorMessage,
  eventText,
  isConflict,
  REASON_MAX,
  reasonError,
  suggestedAssessments,
} from '@/lib/flagReview';
import { DEFAULT_K, INDICATORS } from '@/lib/report';

export function InstructorFlagPage() {
  const { projectId = '', flagId = '' } = useParams();
  const [detail, setDetail] = useState<FlagDetail | null>(null);
  const [why, setWhy] = useState<FlagIndicatorExplanation | null>(null);
  const [k, setK] = useState(DEFAULT_K);
  const [mode, setMode] = useState<string>();
  const [closed, setClosed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([getFlag(flagId), getFlagExplanation(flagId)])
      .then(([d, w]) => {
        if (!active) return;
        setDetail(d);
        setWhy(w);
        setError(null);
        // Only says why the model is silent; the page works without it.
        getGroupReport(d.flag.groupId)
          .then((r) => active && setMode(r.analysisRun?.mode))
          .catch(() => undefined);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Không thể tải cờ.');
      });
    return () => {
      active = false;
    };
  }, [flagId, reload]);

  // The bars mark the Project's own threshold; the default stays if it cannot be read.
  useEffect(() => {
    let active = true;
    projectApi
      .get(projectId)
      .then(({ project }) => {
        if (!active) return;
        setK(project.flagThresholdK ?? DEFAULT_K);
        setClosed(project.status === 'CLOSED');
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [projectId]);

  const invalid = reasonError(reason);

  async function decide(decision: FlagDecision) {
    setTouched(true);
    if (invalid || !detail) return;
    setSaving(true);
    try {
      await decideFlag(flagId, decision, reason.trim(), detail.flag.version);
      toast.success(`${DECISION_LABEL[decision]}: đã lưu.`);
      setReason('');
      setTouched(false);
      setReload((n) => n + 1);
    } catch (err) {
      toast.error(decisionErrorMessage(err));
      if (isConflict(err)) setReload((n) => n + 1);
    } finally {
      setSaving(false);
    }
  }

  const flag = detail?.flag;
  const actions = flag && !closed ? availableActions(flag.status) : [];

  return (
    <div className="space-y-4">
      <Toaster />
      <header>
        <Link
          to={`/instructor/projects/${projectId}/flags`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Danh sách cờ
        </Link>
        <DetailHeader
          title={
            flag ? (
              <Link
                to={`/instructor/projects/${flag.projectId}/groups/${flag.groupId}/members/${flag.memberId}`}
                className="text-primary hover:underline"
              >
                {flag.studentName}
              </Link>
            ) : (
              'Contribution Flag'
            )
          }
          facts={
            flag
              ? [
                  {
                    label: 'MSSV',
                    value: flag.studentCode && (
                      <span className="font-mono">{flag.studentCode}</span>
                    ),
                  },
                  { label: 'Group', value: flag.groupName },
                  { label: 'Trạng thái cờ', value: <FlagStatusBadge status={flag.status} /> },
                  { label: 'Contribution Score', value: why?.contributionScore?.toFixed(2) },
                  { label: 'Tạo ngày', value: formatDate(flag.createdAt) },
                ]
              : []
          }
        >
          {flag && <p className="text-sm text-secondary-foreground">Xem xét Contribution Flag</p>}
        </DetailHeader>
      </header>

      <AiNotice />

      {error ? (
        <EmptyState title="Không tải được cờ" description={error} />
      ) : !detail || !flag ? (
        <p className="text-sm text-muted-foreground">Đang tải…</p>
      ) : (
        <>
          <section className="space-y-2 rounded-xl border bg-card p-4">
            <FlagExplanation text={why?.explanation ?? flag.explanation} mode={mode} />
            {why && why.indicators.length > 0 && (
              <div>
                {why.indicators.map((i) => (
                  <IndicatorBar
                    key={i.code}
                    label={INDICATORS.find(({ key }) => key === i.code)?.label ?? i.code}
                    value={i.value}
                    k={k}
                  />
                ))}
                <p className="text-xs text-muted-foreground">
                  Vạch liền: 1.00 = trung bình của Group (Fair Share) · Vạch đứt: ngưỡng{' '}
                  {k.toFixed(2)}
                </p>
              </div>
            )}
          </section>

          {(flag.status === 'OPEN' || flag.status === 'AWAITING_EXPLANATION') && (
            <section className="space-y-2 px-4 text-muted-foreground">
              <h2 className="text-sm font-medium">Gợi ý đánh giá thêm trước khi quyết định</h2>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {suggestedAssessments(why?.indicators ?? []).map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </section>
          )}

          {detail.explanations.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-semibold">Giải trình của Student</h2>
              <ul className="space-y-2">
                {detail.explanations.map((e) => (
                  <li key={e.id} className="rounded-xl border bg-card p-3 text-sm">
                    <p className="text-muted-foreground">{formatDate(e.submittedAt)}</p>
                    <p className="wrap-anywhere">{e.content}</p>
                    {e.evidenceLink && (
                      <a
                        href={e.evidenceLink}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline"
                      >
                        Minh chứng
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {actions.length > 0 && (
            <section className="space-y-2 rounded-xl border bg-card p-4">
              <label htmlFor="reason" className="font-semibold">
                {actions.includes('reopen')
                  ? 'Lý do mở lại'
                  : actions.includes('request-explanation')
                    ? 'Lý do quyết định, hoặc nội dung yêu cầu giải trình gửi Student'
                    : 'Lý do quyết định'}
              </label>
              <Textarea
                id="reason"
                value={reason}
                maxLength={REASON_MAX}
                onChange={(e) => setReason(e.target.value)}
                onBlur={() => setTouched(true)}
                placeholder="Ví dụ: Không có commit và Task Done nào trong 4 tuần, Peer Review thấp."
                aria-invalid={touched && invalid !== null}
              />
              {touched && invalid && <p className="text-sm text-destructive">{invalid}</p>}
              <p className="text-xs text-muted-foreground">
                Quyết định không thay đổi Contribution Score hay kết quả học tập.
              </p>
              <div className="flex flex-wrap gap-2">
                {actions.includes('confirm') && (
                  <Button
                    variant="destructive"
                    disabled={saving}
                    onClick={() => {
                      setTouched(true);
                      if (!invalid) setConfirming(true);
                    }}
                  >
                    {DECISION_LABEL.confirm}
                  </Button>
                )}
                {actions.includes('reject') && (
                  <Button variant="outline" disabled={saving} onClick={() => void decide('reject')}>
                    {DECISION_LABEL.reject}
                  </Button>
                )}
                {actions.includes('request-explanation') && (
                  <Button
                    variant="secondary"
                    disabled={saving}
                    onClick={() => void decide('request-explanation')}
                  >
                    {DECISION_LABEL['request-explanation']}
                  </Button>
                )}
                {actions.includes('reopen') && (
                  <Button disabled={saving} onClick={() => void decide('reopen')}>
                    {DECISION_LABEL.reopen}
                  </Button>
                )}
              </div>
            </section>
          )}

          <section className="space-y-2">
            <h2 className="font-semibold">Lịch sử quyết định</h2>
            <ol className="space-y-2">
              {detail.events.map((e, i) => (
                <li key={i} className="rounded-lg border bg-card p-3 text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">{eventText(e)}</span>
                    <span className="text-muted-foreground">{formatDate(e.occurredAt)}</span>
                  </div>
                  {e.reason && e.reason !== 'DATA_CHANGED' && e.reason !== 'MEMBER_LEFT' && (
                    <p className="mt-1 wrap-anywhere">{e.reason}</p>
                  )}
                </li>
              ))}
            </ol>
          </section>

          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title={`Xác nhận ${flag.studentName} là Free-rider?`}
            description="Student sẽ được ghi là Free-rider trong báo cáo của Instructor và được thông báo. Contribution Score không thay đổi; có thể mở lại cờ sau."
            confirmLabel={DECISION_LABEL.confirm}
            destructive
            onConfirm={() => void decide('confirm')}
          />
        </>
      )}
    </div>
  );
}
