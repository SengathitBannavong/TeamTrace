import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '@/api/client';
import { notificationsApi, type Notification } from '@/api/notifications';
import { EmptyState } from '@/components/EmptyState';
import { cn } from 'cn';

export function NotificationsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void notificationsApi
      .list()
      .then(({ notifications }) => {
        if (active) setItems(notifications);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Không thể tải thông báo.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function open(item: Notification) {
    try {
      if (!item.isRead) await notificationsApi.markRead(item.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể đánh dấu đã đọc.');
      return;
    }
    // The layout badge refetches on route change.
    navigate(item.link ?? '/');
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Thông báo</h1>
      {error && (
        <p role="alert" className="rounded-md bg-danger-bg p-3 text-sm text-danger-fg">
          {error}
        </p>
      )}
      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải thông báo…</p>
      ) : items.length === 0 && !error ? (
        <EmptyState title="Chưa có thông báo nào" />
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => void open(item)}
                className={cn(
                  'flex w-full items-start justify-between gap-3 rounded-lg border p-4 text-left text-sm hover:bg-muted',
                  item.isRead ? 'bg-card text-muted-foreground' : 'bg-accent font-semibold',
                )}
              >
                <span>{item.content}</span>
                <time className="shrink-0 text-xs font-normal text-muted-foreground">
                  {new Date(item.createdAt).toLocaleDateString('vi-VN')}
                </time>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
