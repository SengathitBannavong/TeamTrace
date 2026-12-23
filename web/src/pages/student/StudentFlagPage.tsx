import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import {
  getFlag,
  getFlagExplanation,
  submitExplanation,
  type FlagDetail,
  type FlagIndicatorExplanation,
} from '@/api/flags';
import { projectApi } from '@/api/projects';
import { AiNotice } from '@/components/AiNotice';
import { DetailHeader } from '@/components/DetailHeader';
import { EmptyState } from '@/components/EmptyState';
import { FlagExplanation } from '@/components/FlagExplanation';
import { FlagStatusBadge } from '@/components/FlagStatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/date';
import {
  canAnswer,
  CONTENT_MAX,
  explanationErrors,
  LINK_MAX,
  NEXT_STEP,
  requestMessage,
  submitErrorMessage,
} from '@/lib/flagExplanation';

export function StudentFlagPage() {
  const { flagId = '' } = useParams();
  const [detail, setDetail] = useState<FlagDetail | null>(null);
  const [projectName, setProjectName] = useState<string>();
  const [why, setWhy] = useState<FlagIndicatorExplanation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [content, setContent] = useState('');
  const [link, setLink] = useState('');
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([getFlag(flagId), getFlagExplanation(flagId)])
      .then(([d, w]) => {
        if (!active) return;
        setDetail(d);
        setWhy(w);
        setError(null);
        // Without its name the page still shows the Group.
        projectApi
          .get(d.flag.projectId)
          .then(({ project }) => active && setProjectName(project.name))
          .catch(() => undefined);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Không thể tải cờ.');
      });
    return () => {
      active = false;
    };
  }, [flagId, reload]);

  const errors = explanationErrors(content, link);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (errors.content || errors.link) return;
    setSending(true);
    try {
      await submitExplanation(flagId, content.trim(), link.trim() || undefined);
      toast.success('Đã gửi giải trình cho giảng viên.');
      setContent('');
      setLink('');
      setTouched(false);
    } catch (err) {
      toast.error(submitErrorMessage(err));
    } finally {
      setSending(false);
      setReload((n) => n + 1);
    }
  }

  const flag = detail?.flag;
  const last = detail?.events.at(-1);
  const decidedAt =
    flag?.status === 'CONFIRMED' || flag?.status === 'REJECTED' ? last?.occurredAt : undefined;
  const request = detail ? requestMessage(detail.events) : null;

  return (
    <div className="space-y-4">
      <header>
        <Link to="/student/flags" className="text-sm text-muted-foreground hover:underline">
          ← Cờ đóng góp của tôi
        </Link>
        <DetailHeader
          title="Cờ đóng góp"
          facts={
            flag
              ? [
                  { label: 'Project', value: projectName },
                  { label: 'Group', value: flag.groupName },
                  {
                    label: 'Trạng thái',
                    value: <FlagStatusBadge status={flag.status} viewer="student" />,
                  },
                  { label: 'Contribution Score', value: why?.contributionScore?.toFixed(2) },
                  { label: 'Tạo ngày', value: formatDate(flag.createdAt) },
                  { label: 'Quyết định ngày', value: decidedAt && formatDate(decidedAt) },
                ]
              : []
          }
        >
          {flag && flag.status !== 'AWAITING_EXPLANATION' && (
            <p className="text-sm text-secondary-foreground">{NEXT_STEP[flag.status]}</p>
          )}
        </DetailHeader>
      </header>

      <AiNotice />

      {error ? (
        <EmptyState title="Không tải được cờ" description={error} />
      ) : !detail || !flag ? (
        <p className="text-sm text-muted-foreground">Đang tải…</p>
      ) : (
        <>
          {request && (
            <section className="space-y-1 rounded-xl border bg-card p-4 text-sm">
              <h2 className="font-semibold">Yêu cầu của giảng viên</h2>
              <p className="wrap-anywhere whitespace-pre-wrap">{request}</p>
            </section>
          )}

          {canAnswer(flag.status) && (
            <form
              onSubmit={(e) => void onSubmit(e)}
              className="space-y-3 rounded-xl border bg-card p-4"
              noValidate
            >
              <h2 className="font-semibold">Gửi giải trình</h2>
              <div className="space-y-1">
                <label htmlFor="content" className="text-sm font-medium">
                  Nội dung
                </label>
                <Textarea
                  id="content"
                  value={content}
                  maxLength={CONTENT_MAX}
                  onChange={(e) => setContent(e.target.value)}
                  aria-invalid={touched && !!errors.content}
                />
                {touched && errors.content && (
                  <p className="text-sm text-destructive">{errors.content}</p>
                )}
              </div>
              <div className="space-y-1">
                <label htmlFor="evidence" className="text-sm font-medium">
                  Link minh chứng (không bắt buộc)
                </label>
                <Input
                  id="evidence"
                  type="url"
                  value={link}
                  maxLength={LINK_MAX}
                  placeholder="https://"
                  onChange={(e) => setLink(e.target.value)}
                  aria-invalid={touched && !!errors.link}
                />
                {touched && errors.link && (
                  <p className="text-sm text-destructive">{errors.link}</p>
                )}
              </div>
              <Button type="submit" disabled={sending}>
                {sending ? 'Đang gửi…' : 'Gửi giải trình'}
              </Button>
            </form>
          )}

          <section className="space-y-2 rounded-xl border bg-card p-4">
            <h2 className="font-semibold">Vì sao có cờ này</h2>
            <FlagExplanation text={why?.explanation ?? flag.explanation} />
          </section>

          {detail.explanations.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-semibold">Giải trình đã gửi</h2>
              <ul className="space-y-2">
                {detail.explanations.map((e) => (
                  <li key={e.id} className="rounded-xl border bg-card p-3 text-sm">
                    <p className="text-muted-foreground">{formatDate(e.submittedAt)}</p>
                    <p className="wrap-anywhere whitespace-pre-wrap">{e.content}</p>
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
        </>
      )}
    </div>
  );
}
