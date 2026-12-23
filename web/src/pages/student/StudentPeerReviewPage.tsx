import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import {
  peerReviewApi,
  type MyPeerReviewResult,
  type PeerReviewMember,
  type PeerReviewRound,
  type PeerReviewSubmission,
} from '@/api/peerReview';
import { projectApi, type StudentProject } from '@/api/projects';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DetailHeader } from '@/components/DetailHeader';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/date';
import {
  COMMENT_MAX,
  completeRatings,
  draftsFromRatings,
  isRoundOpen,
  validateAll,
  type RatingDrafts,
} from '@/lib/peerReview';
import { cn } from 'cn';

// Index + 1 is the score (BR-13 fixes 1–5, not the wording).
const SCORE_LABELS = [
  'Hầu như không đóng góp',
  'Đóng góp ít hơn phần được giao',
  'Hoàn thành phần được giao',
  'Đóng góp tốt, chủ động',
  'Đóng góp rất tốt, giúp cả nhóm',
];

function showError(err: unknown, fallback: string) {
  toast.error(err instanceof ApiError ? err.message : fallback);
}

export function StudentPeerReviewPage() {
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [projectId, setProjectId] = useState('');
  const [openIds, setOpenIds] = useState(new Set<string>());
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [round, setRound] = useState<PeerReviewRound | null>(null);
  const [loadedFor, setLoadedFor] = useState('');
  const [ratees, setRatees] = useState<PeerReviewMember[]>([]);
  const [submission, setSubmission] = useState<PeerReviewSubmission | null>(null);
  const [drafts, setDrafts] = useState<RatingDrafts>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [results, setResults] = useState<MyPeerReviewResult[]>([]);
  // A submitted review opens read-only; it can still be changed until the round closes (UC14).
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  useEffect(() => {
    let active = true;
    void projectApi
      .listMine()
      .then(async ({ projects: listed }) => {
        // Start on a Project that waits for a review. One that fails to load counts as not open.
        const open = await Promise.all(
          listed.map(({ id }) =>
            peerReviewApi
              .listRounds(id)
              .then(({ items }) => items.some((item) => isRoundOpen(item)))
              .catch(() => false),
          ),
        );
        if (!active) return;
        const waiting = listed.filter((_, i) => open[i]);
        setProjects(listed);
        setOpenIds(new Set(waiting.map(({ id }) => id)));
        setProjectId((waiting[0] ?? listed[0])?.id ?? '');
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadFailed(true);
        showError(err, 'Không thể tải danh sách Project.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!projectId) return;
    void (async () => {
      try {
        const { items } = await peerReviewApi.listRounds(projectId);
        const open = items.find((item) => isRoundOpen(item)) ?? null;
        const mineSoFar = open ? [] : (await peerReviewApi.listMyResults(projectId)).results;
        if (!active) return;
        setResults(mineSoFar);
        setEditing(false);
        if (!open) {
          setRound(null);
          setRatees([]);
          setSubmission(null);
          setDrafts({});
          setLoadedFor(projectId);
          return;
        }
        const mine = await peerReviewApi.getMySubmission(open.id);
        if (!active) return;
        setRound(mine.round);
        setRatees(mine.ratees);
        setSubmission(mine.submission);
        setDrafts(draftsFromRatings(mine.submission?.ratings ?? []));
        setErrors({});
        setLoadedFor(projectId);
      } catch (err) {
        if (active) showError(err, 'Không thể tải Peer Review.');
      }
    })();
    return () => {
      active = false;
    };
  }, [projectId]);

  const submitted = submission?.status === 'SUBMITTED' && !editing;
  const rateeIds = ratees.map((member) => member.memberId);

  function update(memberId: string, patch: Partial<RatingDrafts[string]>) {
    setDrafts((prev) => ({
      ...prev,
      [memberId]: {
        score: prev[memberId]?.score ?? null,
        comment: prev[memberId]?.comment ?? '',
        ...patch,
      },
    }));
    setErrors((prev) => {
      const { [memberId]: _removed, ...rest } = prev;
      return rest;
    });
  }

  async function saveDraft(): Promise<boolean> {
    if (!round) return false;
    try {
      const { submission: saved } = await peerReviewApi.saveDraft(
        round.id,
        completeRatings(rateeIds, drafts),
      );
      setSubmission(saved);
      return true;
    } catch (err) {
      showError(err, 'Không thể lưu nháp.');
      return false;
    }
  }

  async function onSaveDraft() {
    setBusy(true);
    if (await saveDraft()) {
      const skipped = rateeIds.length - completeRatings(rateeIds, drafts).length;
      toast.success(
        skipped > 0
          ? `Đã lưu nháp. ${skipped} đánh giá chưa đủ điểm và nhận xét nên chưa được lưu.`
          : 'Đã lưu nháp.',
      );
    }
    setBusy(false);
  }

  function onAskSubmit() {
    const found = validateAll(rateeIds, drafts);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      toast.error('Hãy đánh giá đầy đủ tất cả thành viên trước khi nộp.');
      return;
    }
    setConfirmSubmit(true);
  }

  async function onSubmit() {
    if (!round) return;
    setBusy(true);
    try {
      if (!(await saveDraft())) return;
      const { submission: done } = await peerReviewApi.submit(round.id);
      setSubmission(done);
      setEditing(false);
      toast.success('Đã nộp Peer Review.');
    } catch (err) {
      showError(err, 'Không thể nộp Peer Review.');
    } finally {
      setBusy(false);
    }
  }

  const ready = loadedFor === projectId;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Peer Review</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Chấm điểm 1 đến 5 và nhận xét từng thành viên trong Group của bạn.
        </p>
      </header>

      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải Project…</p>
      ) : loadFailed ? (
        <EmptyState title="Không thể tải danh sách Project." description="Hãy tải lại trang." />
      ) : projects.length === 0 ? (
        <EmptyState title="Bạn chưa tham gia Project nào." />
      ) : (
        <>
          <label className="block space-y-1 text-sm sm:max-w-md">
            <span>Project</span>
            <select
              className="w-full h-9 rounded-md border bg-card px-3"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
            >
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                  {openIds.has(project.id) && ' (đang mở)'}
                </option>
              ))}
            </select>
          </label>

          {!ready ? (
            <p className="text-sm text-muted-foreground">Đang tải…</p>
          ) : !round ? (
            <>
              <EmptyState
                title="Chưa có vòng Peer Review đang mở."
                description="Giảng viên sẽ mở vòng mới khi đến hạn đánh giá."
              />
              {results.length > 0 && (
                <section className="space-y-2 rounded-xl border bg-card p-4">
                  <h2 className="font-semibold">Điểm trung bình của bạn</h2>
                  <ul className="divide-y text-sm">
                    {results.map((result) => (
                      <li key={result.roundId} className="flex justify-between gap-3 py-2">
                        <span>Vòng đóng ngày {formatDate(result.closedAt)}</span>
                        <strong>{result.average.toFixed(1)} / 5</strong>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">
                    Chỉ hiện vòng đã đóng có từ 2 người đánh giá bạn. Người đánh giá được ẩn danh.
                  </p>
                </section>
              )}
            </>
          ) : ratees.length === 0 ? (
            <EmptyState
              title="Không có thành viên nào để đánh giá."
              description="Bạn cần ở trong một Group có từ 2 thành viên."
            />
          ) : (
            <section className="space-y-4">
              <DetailHeader
                as="h2"
                title="Vòng đang mở"
                facts={[
                  { label: 'Hạn nộp', value: formatDate(round.closesAt) },
                  { label: 'Cần đánh giá', value: `${ratees.length} thành viên` },
                  {
                    label: 'Bài của bạn',
                    value:
                      submission?.status === 'SUBMITTED'
                        ? 'Đã nộp, có thể sửa trước hạn'
                        : submission?.status === 'DRAFT'
                          ? 'Bản nháp, chưa nộp'
                          : 'Chưa nộp',
                  },
                ]}
              />
              <ol
                aria-label="Ý nghĩa điểm"
                className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
              >
                {SCORE_LABELS.map((label, i) => (
                  <li key={label}>
                    {i + 1} = {label}
                  </li>
                ))}
              </ol>
              <ul className="grid gap-3 lg:grid-cols-2">
                {ratees.map((member) => {
                  const draft = drafts[member.memberId];
                  const length = draft?.comment.length ?? 0;
                  return (
                    <li key={member.memberId} className="space-y-3 rounded-xl border bg-card p-4">
                      <div className="font-semibold">{member.name}</div>
                      <div
                        role="radiogroup"
                        aria-label={`Điểm cho ${member.name}`}
                        className="flex flex-wrap items-center gap-2"
                      >
                        {[1, 2, 3, 4, 5].map((score) => (
                          <Button
                            key={score}
                            type="button"
                            role="radio"
                            aria-checked={draft?.score === score}
                            aria-label={`${score}: ${SCORE_LABELS[score - 1]}`}
                            title={SCORE_LABELS[score - 1]}
                            variant={draft?.score === score ? 'primary' : 'outline'}
                            size="sm"
                            className="min-w-10"
                            disabled={submitted || busy}
                            onClick={() => update(member.memberId, { score })}
                          >
                            {score}
                          </Button>
                        ))}
                        {draft?.score && (
                          <span className="text-xs text-muted-foreground">
                            {SCORE_LABELS[draft.score - 1]}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1">
                        <Textarea
                          aria-label={`Nhận xét cho ${member.name}`}
                          value={draft?.comment ?? ''}
                          maxLength={COMMENT_MAX}
                          readOnly={submitted}
                          onChange={(event) =>
                            update(member.memberId, { comment: event.target.value })
                          }
                          placeholder="Nhận xét (1 đến 1000 ký tự)"
                        />
                        <div
                          className={cn(
                            'text-right text-xs text-muted-foreground',
                            length >= COMMENT_MAX && 'text-danger-fg',
                          )}
                        >
                          {length}/{COMMENT_MAX}
                        </div>
                      </div>
                      {errors[member.memberId] && (
                        <p role="alert" className="text-sm text-danger-fg">
                          {errors[member.memberId]}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
              {submitted && (
                <Button variant="outline" onClick={() => setEditing(true)}>
                  Sửa đánh giá
                </Button>
              )}
              {!submitted && (
                <div className="flex flex-col gap-2 sm:flex-row">
                  {/* Saving a draft would withdraw the submitted review, so editing only resubmits. */}
                  {!editing && (
                    <Button variant="outline" disabled={busy} onClick={() => void onSaveDraft()}>
                      Lưu nháp
                    </Button>
                  )}
                  <Button disabled={busy} onClick={onAskSubmit}>
                    Nộp
                  </Button>
                </div>
              )}
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmSubmit}
        onOpenChange={setConfirmSubmit}
        title="Nộp Peer Review?"
        description="Bạn có thể sửa và nộp lại cho đến khi vòng Peer Review đóng."
        confirmLabel="Nộp"
        onConfirm={() => void onSubmit()}
      />
    </div>
  );
}
