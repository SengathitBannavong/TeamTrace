import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { taskApi, type UserGroupSummary } from '@/api/tasks';
import { useAuth } from '@/auth/AuthContext';

export function StudentHomePage() {
  const { user } = useAuth();
  const [groups, setGroups] = useState<UserGroupSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    taskApi
      .listMyGroups()
      .then((res) => setGroups(res.groups))
      .catch(() => setGroups([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-lg border bg-card p-6">
        <h1 className="mb-1 text-xl font-semibold">Trang sinh viên</h1>
        <p className="text-sm text-muted-foreground">Xin chào, {user?.name}.</p>
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Nhóm của tôi</h2>
        {loading ? (
          <p className="text-sm text-muted-foreground">Đang tải danh sách nhóm…</p>
        ) : groups.length === 0 ? (
          <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
            Bạn chưa tham gia nhóm nào.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {groups.map((g) => (
              <Link
                key={g.groupId}
                to={`/student/groups/${g.groupId}/tasks`}
                className="block rounded-lg border bg-card p-4 transition-colors hover:bg-accent/40"
              >
                <div className="text-xs text-muted-foreground">{g.projectName}</div>
                <div className="mt-1 font-semibold">{g.groupName}</div>
                <div className="mt-2 text-xs text-muted-foreground">
                  Vai trò: {g.isLeader ? 'Nhóm trưởng' : 'Thành viên'}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
