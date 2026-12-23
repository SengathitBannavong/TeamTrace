import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { peerReviewApi, type PeerReviewRound } from '@/api/peerReview';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/date';
import { nameWithCode } from '@/lib/grouping';
import { deadlineInDays, isRoundOpen, isoToLocalInput, localInputToIso } from '@/lib/peerReview';
import { useProject } from './InstructorProjectLayout';

type Progress = Awaited<ReturnType<typeof peerReviewApi.getProgress>>;

function showError(err: unknown, fallback: string) {
  toast.error(err instanceof ApiError ? err.message : fallback);
}

type RoundCardProps = { round: PeerReviewRound; number: number; onChanged: () => void };

function RoundCard({ round, number, onChanged }: RoundCardProps) {
  const { closed } = useProject();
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
    <li className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="font-semibold">Vòng {number}</h3>
        <Badge
          variant="secondary"
          className={
            open ? 'bg-info-bg text-info-fg' : round.closedAt ? '' : 'bg-warning-bg text-warning-fg'
          }
        >
          {status}
        </Badge>
        <span className="text-sm text-muted-foreground">
          Mở {formatDate(round.openedAt)} · Hạn nộp {formatDate(round.closesAt)}
        </span>
      </div>

      {progress && (
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-3">
            <progress
              className="h-2 flex-1 overflow-hidden rounded-full accent-primary [&::-webkit-progress-bar]:bg-(--chart-track) [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-chart-1 [&::-moz-progress-bar]:bg-chart-1"
              aria-label={`Tiến độ nộp vòng ${number}`}
              value={progress.submittedMembers}
              max={progress.totalMembers || 1}
            />
            <span>
              <strong>
                {progress.submittedMembers}/{progress.totalMembers}
              </strong>{' '}
              đã nộp
            </span>
          </div>
          {progress.submittedMembers < progress.totalMembers && (
            <details open={!round.closedAt}>
              <summary className="mb-2 w-fit cursor-pointer text-muted-foreground hover:text-foreground">
                Chi tiết theo Group ({progress.totalMembers - progress.submittedMembers} chưa nộp)
              </summary>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {progress.groups.map((group) => {
                  const missing = group.missingMembers;
                  const done = missing.length === 0;
                  return (
                    <li key={group.groupId} className="rounded-lg border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{group.name}</span>
                        <span className={done ? 'text-muted-foreground' : 'text-warning-fg'}>
                          {group.totalMembers - missing.length}/{group.totalMembers} đã nộp
                        </span>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {done
                          ? 'Cả Group đã nộp.'
                          : `Chưa nộp: ${missing.map(nameWithCode).join(', ')}`}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
        </div>
      )}

      {!closed && !round.closedAt && (
        <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-end">
          <label className="block space-y-1 text-sm sm:w-64">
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
          <Button
            variant="destructive"
            className="sm:ml-auto"
            disabled={busy}
            onClick={() => setConfirmClose(true)}
          >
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
  const { project, closed } = useProject();
  const projectId = project.id;
  const [rounds, setRounds] = useState<PeerReviewRound[]>([]);
  const [loadedFor, setLoadedFor] = useState('');
  const [closesAt, setClosesAt] = useState('');
  const [opening, setOpening] = useState(false);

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

  const roundsLoaded = loadedFor === projectId;
  const currentRounds = roundsLoaded ? rounds : [];
  // The server keeps one round open at a time, so the form only shows when it can succeed.
  const canOpen = !closed && roundsLoaded && currentRounds.every((round) => round.closedAt);

  return (
    <div className="space-y-4">
      {canOpen && (
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <h2 className="font-semibold">Mở vòng mới</h2>
          <div className="flex flex-wrap items-end gap-2">
            <label className="block w-full space-y-1 text-sm sm:w-64">
              <span>Hạn nộp</span>
              <Input
                type="datetime-local"
                value={closesAt}
                onChange={(event) => setClosesAt(event.target.value)}
              />
            </label>
            {[3, 7, 14].map((days) => (
              <Button
                key={days}
                variant="outline"
                onClick={() => setClosesAt(deadlineInDays(days))}
              >
                {days} ngày
              </Button>
            ))}
            <Button
              className="w-full sm:ml-auto sm:w-auto"
              disabled={!closesAt || opening}
              onClick={() => void openRound()}
            >
              {opening ? 'Đang mở…' : 'Mở vòng Peer Review'}
            </Button>
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-semibold">Các vòng đã mở</h2>
        {!roundsLoaded ? (
          <p className="text-sm text-muted-foreground">Đang tải các vòng…</p>
        ) : currentRounds.length === 0 ? (
          <EmptyState title="Project này chưa có vòng Peer Review." />
        ) : (
          <ul className="space-y-3">
            {currentRounds.map((round, index) => (
              <RoundCard
                key={round.id}
                round={round}
                number={currentRounds.length - index}
                onChanged={() => void loadRounds(projectId)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
