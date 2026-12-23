import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { feedbackApi, type FeedbackRecipientGroup, type InstructorFeedback } from '@/api/feedback';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/date';
import { nameWithCode } from '@/lib/grouping';
import { useProject } from './InstructorProjectLayout';

const CONTENT_MAX = 2000;
const RECENT = 5;
const SELECT = 'h-9 w-full rounded-md border bg-card px-3';

export function InstructorFeedbackPage() {
  const { project, closed } = useProject();
  // The Group and Student live in the URL, so a report page can link here with both chosen.
  const [params, setParams] = useSearchParams();
  const [groups, setGroups] = useState<FeedbackRecipientGroup[] | null>(null);
  const [sent, setSent] = useState<{ groupId: string; items: InstructorFeedback[] } | null>(null);
  const [allFor, setAllFor] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const group = groups?.find((g) => g.id === params.get('group')) ?? groups?.[0];
  const groupId = group?.id;
  const student = group?.students.find((s) => s.id === params.get('student'));

  useEffect(() => {
    let active = true;
    void feedbackApi
      .listRecipients(project.id)
      .then((r) => active && setGroups(r.groups))
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách Group.');
        }
      });
    return () => {
      active = false;
    };
  }, [project.id]);

  useEffect(() => {
    let active = true;
    if (!groupId) return;
    void feedbackApi
      .listForGroup(groupId)
      .then((r) => active && setSent({ groupId, items: r.feedback }))
      .catch(() => active && toast.error('Không thể tải nhận xét của Group.'));
    return () => {
      active = false;
    };
  }, [groupId]);

  async function sendFeedback(event: FormEvent) {
    event.preventDefault();
    if (!groupId) return;
    setSending(true);
    try {
      await feedbackApi.send(groupId, content, student?.id);
      setContent('');
      toast.success(`Đã gửi nhận xét tới ${student?.name ?? group?.name}.`);
      const { feedback } = await feedbackApi.listForGroup(groupId);
      setSent({ groupId, items: feedback });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Không thể gửi nhận xét.');
    } finally {
      setSending(false);
    }
  }

  if (error) return <EmptyState title="Không tải được danh sách Group" description={error} />;
  if (!groups) return <p className="text-sm text-muted-foreground">Đang tải Group…</p>;
  if (!group) return <EmptyState title="Project chưa có Group" />;

  const items = sent?.groupId === groupId ? sent?.items : undefined;
  const shown = allFor === groupId ? items : items?.slice(0, RECENT);

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-5">
      <form
        onSubmit={(event) => void sendFeedback(event)}
        className="space-y-4 rounded-xl border bg-card p-4 lg:sticky lg:top-4 lg:col-span-2"
      >
        <h2 className="font-semibold">{closed ? 'Chọn Group' : 'Gửi nhận xét'}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span>Group</span>
            <select
              className={SELECT}
              value={group.id}
              onChange={(event) => setParams({ group: event.target.value }, { replace: true })}
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          {!closed && (
            <label className="block space-y-1 text-sm">
              <span>Người nhận</span>
              <select
                className={SELECT}
                value={student?.id ?? ''}
                onChange={(event) =>
                  setParams(
                    event.target.value
                      ? { group: group.id, student: event.target.value }
                      : { group: group.id },
                    { replace: true },
                  )
                }
              >
                <option value="">Toàn bộ Group</option>
                {group.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {nameWithCode(s)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {!closed && (
          <>
            <label className="block space-y-1 text-sm">
              <span>Nội dung</span>
              <Textarea
                required
                maxLength={CONTENT_MAX}
                className="max-h-60 min-h-28"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="Ví dụ: Nhóm nên chia nhỏ Task và review PR của nhau thường xuyên hơn."
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {student ? `Gửi riêng cho ${nameWithCode(student)}` : 'Gửi cho cả Group'} ·{' '}
                {content.length}/{CONTENT_MAX}
              </span>
              <Button type="submit" disabled={!content.trim() || sending}>
                {sending ? 'Đang gửi…' : 'Gửi nhận xét'}
              </Button>
            </div>
          </>
        )}
      </form>

      <section className="space-y-3 lg:col-span-3">
        <h2 className="font-semibold wrap-anywhere">
          Đã gửi cho {group.name}
          {items && items.length > 0 && (
            <span className="font-normal text-muted-foreground"> ({items.length})</span>
          )}
        </h2>
        {!items ? (
          <p className="text-sm text-muted-foreground">Đang tải nhận xét…</p>
        ) : items.length === 0 ? (
          <EmptyState title="Group này chưa có nhận xét" />
        ) : (
          <div className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
            {shown?.map((item) => (
              // One name for all: opening a row closes the other one, so the list stays short.
              <details key={item.id} name="feedback" className="group">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-muted [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1 truncate font-medium sm:w-48 sm:flex-none">
                    {item.studentName
                      ? nameWithCode({ name: item.studentName, studentCode: item.studentCode })
                      : 'Toàn Group'}
                  </span>
                  <span className="order-last w-full truncate text-secondary-foreground group-open:invisible max-sm:group-open:hidden sm:order-none sm:w-0 sm:flex-1">
                    {item.content}
                  </span>
                  <time dateTime={item.createdAt} className="text-xs text-muted-foreground">
                    {formatDate(item.createdAt)}
                  </time>
                  <ChevronDown
                    aria-hidden
                    className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
                  />
                </summary>
                <p className="max-h-60 overflow-y-auto px-4 pb-4 wrap-anywhere whitespace-pre-wrap">
                  {item.content}
                </p>
              </details>
            ))}
            {items.length > RECENT && (
              <button
                type="button"
                className="w-full px-4 py-2.5 text-primary hover:bg-muted"
                onClick={() => setAllFor(allFor === groupId ? null : group.id)}
              >
                {allFor === groupId ? 'Thu gọn' : `Xem ${items.length - RECENT} nhận xét cũ hơn`}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
