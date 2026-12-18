import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { peerReviewApi, type PeerReviewRound } from '@/api/peerReview';
import { projectApi, type StudentProject } from '@/api/projects';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { StatCard } from '@/components/StatCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Toaster } from '@/components/ui/sonner';
import { formatDate } from '@/lib/date';
import { isRoundOpen, isoToLocalInput, localInputToIso } from '@/lib/peerReview';

type Progress = Awaited<ReturnType<typeof peerReviewApi.getProgress>>;

function showError(err: unknown, fallback: string) {
  toast.error(err instanceof ApiError ? err.message : fallback);
}

function RoundCard({ round, onChanged }: { round: PeerReviewRound; onChanged: () => void }) {
  const open = isRoundOpen(round);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [closesAt, setClosesAt] = useState(isoToLocalInput(round.closesAt));
  const [confirmClose, setConfirmClose] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void peerReviewApi
      .getProgress(round.id)
      .then((value) => {
        if (active) setProgress(value);
      })
      .catch((err: unknown) => showError(err, 'Không thể tải tiến độ.'));
    return () => {
      active = false;
    };
  }, [round.id]);

  async function extend() {
    const iso = localInputToIso(closesAt);
    if (!iso) {
      toast.error('Hạn mới phải ở tương lai.');
      return;
    }
    setBusy(true);
    try {
      await peerReviewApi.extendRound(round.id, iso);
      toast.success('Đã gia hạn Peer Review.');
      onChanged();
    } catch (err) {
      showError(err, 'Không thể gia hạn.');
    } finally {
      setBusy(false);
    }
  }

  async function close() {
    setBusy(true);
    try {
      await peerReviewApi.closeRound(round.id);
      toast.success('Đã đóng Peer Review.');
      onChanged();
    } catch (err) {
      showError(err, 'Không thể đóng vòng.');
    } finally {
      setBusy(false);
    }
  }

  const status = round.closedAt ? 'Đã đóng' : open ? 'Đang mở' : 'Hết hạn';

  return (
    <li className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-semibold">Vòng Peer Review, mở {formatDate(round.openedAt)}</div>
          <div className="text-sm text-muted-foreground">
            Hạn nộp {formatDate(round.closesAt)} · {status}
          </div>
        </div>
      </div>

      {progress && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-3">
            <StatCard label="Đã nộp" value={progress.submittedMembers} />
            <StatCard label="Tổng thành viên" value={progress.totalMembers} />
          </div>
          {progress.missingMemberIds.length > 0 && (
            <div className="text-sm">
              <div className="font-medium">Chưa nộp ({progress.missingMemberIds.length})</div>
              {/* The API gives group_member ids only and no endpoint maps them to names. */}
              <ul className="mt-1 flex flex-wrap gap-1 text-xs text-muted-foreground">
                {progress.missingMemberIds.map((id) => (
                  <li key={id} className="rounded bg-muted px-2 py-0.5" title={id}>
                    Thành viên {id.slice(0, 8)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {!round.closedAt && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="block flex-1 space-y-1 text-sm">
            <span>Hạn nộp mới</span>
            <Input
              type="datetime-local"
              value={closesAt}
              onChange={(event) => setClosesAt(event.target.value)}
            />
          </label>
          <Button variant="outline" disabled={busy} onClick={() => void extend()}>
            Gia hạn
          </Button>
          <Button variant="destructive" disabled={busy} onClick={() => setConfirmClose(true)}>
            Đóng vòng
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Đóng vòng Peer Review?"
        description="Sau khi đóng, Student không thể nộp hoặc sửa đánh giá nữa."
        confirmLabel="Đóng vòng"
        destructive
        onConfirm={() => void close()}
      />
    </li>
  );
}

export function InstructorPeerReviewPage() {
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [projectId, setProjectId] = useState('');
  const [rounds, setRounds] = useState<PeerReviewRound[]>([]);
  const [loadedFor, setLoadedFor] = useState('');
  const [loading, setLoading] = useState(true);
  const [closesAt, setClosesAt] = useState('');
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    let active = true;
    void projectApi
      .listMine()
      .then(({ projects: listed }) => {
        if (!active) return;
        setProjects(listed);
        setProjectId(listed[0]?.id ?? '');
      })
      .catch((err: unknown) => showError(err, 'Không thể tải danh sách Project.'))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadRounds = useCallback(async (id: string) => {
    try {
      const { items } = await peerReviewApi.listRounds(id);
      setRounds(items);
      setLoadedFor(id);
    } catch (err) {
      showError(err, 'Không thể tải các vòng Peer Review.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (!projectId) return;
    void peerReviewApi
      .listRounds(projectId)
      .then(({ items }) => {
        if (!active) return;
        setRounds(items);
        setLoadedFor(projectId);
      })
      .catch((err: unknown) => showError(err, 'Không thể tải các vòng Peer Review.'));
    return () => {
      active = false;
    };
  }, [projectId]);

  async function openRound() {
    const iso = localInputToIso(closesAt);
    if (!iso) {
      toast.error('Hạn nộp phải ở tương lai.');
      return;
    }
    setOpening(true);
    try {
      await peerReviewApi.openRound(projectId, iso);
      toast.success('Đã mở vòng Peer Review.');
      setClosesAt('');
      await loadRounds(projectId);
    } catch (err) {
      showError(err, 'Không thể mở vòng Peer Review.');
    } finally {
      setOpening(false);
    }
  }

  const currentRounds = loadedFor === projectId ? rounds : [];

  return (
    <div className="space-y-6">
      <Toaster />
      <header>
        <h1 className="text-xl font-semibold">Peer Review</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Mở, gia hạn, đóng vòng đánh giá chéo và theo dõi tiến độ nộp.
        </p>
      </header>

      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải Project…</p>
      ) : projects.length === 0 ? (
        <EmptyState title="Bạn chưa có Project nào." />
      ) : (
        <>
          <div className="space-y-4 rounded-lg border p-4">
            <label className="block space-y-1 text-sm">
              <span>Project</span>
              <select
                className="w-full rounded-md border bg-background px-3 py-2"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
              >
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="block flex-1 space-y-1 text-sm">
                <span>Hạn nộp của vòng mới</span>
                <Input
                  type="datetime-local"
                  value={closesAt}
                  onChange={(event) => setClosesAt(event.target.value)}
                />
              </label>
              <Button disabled={!closesAt || opening} onClick={() => void openRound()}>
                {opening ? 'Đang mở…' : 'Mở vòng Peer Review'}
              </Button>
            </div>
          </div>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Các vòng đã mở</h2>
            {currentRounds.length === 0 ? (
              <EmptyState title="Project này chưa có vòng Peer Review." />
            ) : (
              <ul className="space-y-3">
                {currentRounds.map((round) => (
                  <RoundCard
                    key={round.id}
                    round={round}
                    onChanged={() => void loadRounds(projectId)}
                  />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
