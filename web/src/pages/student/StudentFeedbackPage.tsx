import { useEffect, useState } from 'react';
import { ApiError } from '@/api/client';
import { feedbackApi, type InstructorFeedback } from '@/api/feedback';
import { getMyReports } from '@/api/report';
import { EmptyState } from '@/components/EmptyState';
import { FeedbackList } from '@/components/FeedbackList';

export function StudentFeedbackPage() {
  const [feedback, setFeedback] = useState<InstructorFeedback[]>([]);
  const [projectOf, setProjectOf] = useState(new Map<string, string>());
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
    // Only names the rows; without it they still show the Group.
    getMyReports()
      .then(
        (r) => active && setProjectOf(new Map(r.reports.map((g) => [g.groupId, g.projectName]))),
      )
      .catch(() => undefined);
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
        <EmptyState
          title="Chưa có nhận xét nào"
          description="Bạn sẽ nhận thông báo khi giảng viên gửi nhận xét."
        />
      ) : (
        <FeedbackList
          items={feedback}
          reading
          subheading={(item) => projectOf.get(item.groupId)}
          heading={(item) => `${item.groupName} · ${item.studentId ? 'riêng bạn' : 'cả Group'}`}
        />
      )}
    </div>
  );
}
