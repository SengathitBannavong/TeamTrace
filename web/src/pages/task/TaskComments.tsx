import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { taskApi, type TaskComment as TaskCommentData } from '@/api/task';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { explainTaskError } from '@/lib/task';
import { isSafeTaskCommentLink } from '@/lib/taskComment';

type CommentsLoad =
  | { state: 'loading' }
  | { state: 'ready'; comments: TaskCommentData[] }
  | { state: 'error'; message: string };

export function TaskComments({ taskId, canComment }: { taskId: string; canComment: boolean }) {
  const [load, setLoad] = useState<CommentsLoad>({ state: 'loading' });
  const [content, setContent] = useState('');
  const [links, setLinks] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const count = load.state === 'ready' ? load.comments.length : 0;

  // Like a chat: open at the newest comment, and stay there after sending one.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [count]);

  useEffect(() => {
    let active = true;
    taskApi
      .comments(taskId)
      .then(({ comments }) => active && setLoad({ state: 'ready', comments }))
      .catch(
        (error: unknown) => active && setLoad({ state: 'error', message: explainTaskError(error) }),
      );
    return () => {
      active = false;
    };
  }, [taskId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanContent = content.trim();
    const cleanLinks = links.map((link) => link.trim()).filter(Boolean);
    if (!cleanContent || cleanContent.length > 2000) {
      setSubmitError('Bình luận cần có từ 1 đến 2000 ký tự.');
      return;
    }
    if (cleanLinks.some((link) => link.length > 2048 || !isSafeTaskCommentLink(link))) {
      setSubmitError('Mỗi link phải là URL HTTP hoặc HTTPS hợp lệ (tối đa 2048 ký tự).');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const { comment } = await taskApi.addComment(taskId, {
        content: cleanContent,
        links: cleanLinks,
      });
      setLoad((current) =>
        current.state === 'ready'
          ? { ...current, comments: [...current.comments, comment] }
          : current,
      );
      setContent('');
      setLinks([]);
      toast.success('Đã gửi bình luận.');
    } catch (error) {
      setSubmitError(explainTaskError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="space-y-3 border-t pt-3">
      <h3 className="text-sm font-semibold">
        Bình luận
        {count > 0 && <span className="font-normal text-muted-foreground"> ({count})</span>}
      </h3>
      {load.state === 'loading' && <p className="text-sm">Đang tải bình luận…</p>}
      {load.state === 'error' && (
        <p role="alert" className="text-sm text-danger-fg">
          {load.message}
        </p>
      )}
      {load.state === 'ready' &&
        (load.comments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có bình luận nào.</p>
        ) : (
          <ol
            ref={listRef}
            tabIndex={0}
            aria-label="Danh sách bình luận"
            className="max-h-64 space-y-2 overflow-y-auto overscroll-contain rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {load.comments.map((comment) => (
              <li key={comment.id} className="space-y-1 rounded-md bg-muted/50 p-3">
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{comment.authorName}</span>
                  {' · '}
                  <time dateTime={comment.createdAt}>
                    {new Date(comment.createdAt).toLocaleString('vi-VN', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </p>
                <p className="whitespace-pre-wrap break-words text-sm">{comment.content}</p>
                {comment.links.length > 0 && (
                  <ul className="space-y-1 text-sm">
                    {comment.links.map((link, index) => (
                      <li key={`${link}-${index}`} className="break-all">
                        {isSafeTaskCommentLink(link) ? (
                          <a
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary underline"
                          >
                            {link}
                          </a>
                        ) : (
                          <span>{link}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        ))}
      {canComment && (
        <form className="space-y-2" onSubmit={(event) => void submit(event)}>
          <label htmlFor={`comment-${taskId}`} className="text-sm font-medium">
            Viết bình luận
          </label>
          <Textarea
            id={`comment-${taskId}`}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            maxLength={2000}
            rows={2}
            placeholder="Nhập nội dung bình luận…"
            disabled={submitting}
          />
          {links.map((link, index) => (
            <div key={index} className="flex items-center gap-2">
              <Input
                type="url"
                value={link}
                onChange={(event) =>
                  setLinks((current) =>
                    current.map((item, currentIndex) =>
                      currentIndex === index ? event.target.value : item,
                    ),
                  )
                }
                maxLength={2048}
                aria-label={`Link đính kèm ${index + 1}`}
                placeholder="https://example.com"
                disabled={submitting}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setLinks((current) => current.filter((_, i) => i !== index))}
                disabled={submitting}
                aria-label={`Xoá link ${index + 1}`}
              >
                Xoá
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setLinks((current) => [...current, ''])}
              disabled={submitting}
            >
              Thêm link
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting ? 'Đang gửi…' : 'Gửi bình luận'}
            </Button>
          </div>
          {submitError && (
            <p role="alert" className="text-sm text-danger-fg">
              {submitError}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
