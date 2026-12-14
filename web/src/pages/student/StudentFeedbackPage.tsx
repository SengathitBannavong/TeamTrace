import { useEffect, useState } from 'react';
import { ApiError } from '@/api/client';
import { feedbackApi, type InstructorFeedback } from '@/api/feedback';

export function StudentFeedbackPage() {
  const [feedback, setFeedback] = useState<InstructorFeedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void feedbackApi
      .listMine()
      .then(({ feedback: listedFeedback }) => {
        if (active) setFeedback(listedFeedback);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Không thể tải nhận xét.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold">Nhận xét từ giảng viên</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Bạn chỉ xem được nhận xét gửi tới Group của mình hoặc gửi riêng cho bạn.
        </p>
      </header>
      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải nhận xét…</p>
      ) : error ? (
        <p role="alert" className="rounded-md bg-danger-bg p-3 text-sm text-danger-fg">
          {error}
        </p>
      ) : feedback.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          Chưa có nhận xét nào.
        </p>
      ) : (
        <ul className="space-y-3">
          {feedback.map((item) => (
            <li key={item.id} className="space-y-2 rounded-lg border bg-card p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <h2 className="font-semibold">{item.groupName}</h2>
                <time className="text-xs text-muted-foreground">
                  {new Date(item.createdAt).toLocaleDateString('vi-VN')}
                </time>
              </div>
              <p className="text-sm">{item.content}</p>
              <p className="text-xs text-muted-foreground">Từ {item.instructorName}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
