import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { adminApi, type GrantableRole, type ManagedUser } from '@/api/admin';
import type { Role } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Toaster } from '@/components/ui/sonner';
import { applyUpdated, canManage } from '@/lib/admin';

const ROLE_LABEL: Record<Role, string> = {
  STUDENT: 'Student',
  INSTRUCTOR: 'Instructor',
  ADMIN: 'Admin',
};
const ALL = 'ALL';

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

export function AdminHomePage() {
  const { user: me } = useAuth();
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [notBuilt, setNotBuilt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [lockTarget, setLockTarget] = useState<ManagedUser | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);

  const loading = loadedKey !== `${q}|${role}`;

  useEffect(() => {
    let active = true;
    adminApi
      .listUsers(q, role)
      .then(({ users: listed }) => {
        if (!active) return;
        setUsers(listed);
        setNotBuilt(false);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setUsers([]);
        if (err instanceof ApiError && err.status === 404) setNotBuilt(true);
        else setError(errorMessage(err, 'Không thể tải danh sách tài khoản.'));
      })
      .finally(() => {
        if (active) setLoadedKey(`${q}|${role}`);
      });
    return () => {
      active = false;
    };
  }, [q, role]);

  const run = useCallback(
    async (userId: string, action: () => Promise<{ user: ManagedUser }>, success: string) => {
      setPendingId(userId);
      try {
        const { user: updated } = await action();
        setUsers((current) => applyUpdated(current, updated));
        toast.success(success);
      } catch (err) {
        toast.error(errorMessage(err, 'Không thể cập nhật tài khoản.'));
      } finally {
        setPendingId(null);
      }
    },
    [],
  );

  function toggleRole(target: ManagedUser) {
    const next: GrantableRole = target.role === 'INSTRUCTOR' ? 'STUDENT' : 'INSTRUCTOR';
    void run(
      target.id,
      async () => {
        const { user } = await adminApi.setRole(target.id, next);
        return { user: { ...target, ...user } };
      },
      next === 'INSTRUCTOR' ? 'Đã cấp vai trò Instructor.' : 'Đã thu hồi vai trò Instructor.',
    );
  }

  function confirmLock() {
    if (!lockTarget) return;
    const locked = !lockTarget.locked;
    void run(
      lockTarget.id,
      () => adminApi.setLocked(lockTarget.id, locked),
      locked ? 'Đã khoá tài khoản.' : 'Đã mở khoá tài khoản.',
    );
  }

  return (
    <div className="space-y-6">
      <Toaster />
      <header>
        <h1 className="text-xl font-semibold">Quản lý tài khoản</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cấp hoặc thu hồi vai trò Instructor, khoá hoặc mở khoá tài khoản.
        </p>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          className="sm:max-w-xs"
          placeholder="Tìm theo tên hoặc email"
          aria-label="Tìm tài khoản"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <Select value={role || ALL} onValueChange={(v) => setRole(v === ALL ? '' : (v as Role))}>
          <SelectTrigger className="w-full sm:w-48" aria-label="Lọc theo vai trò">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Tất cả vai trò</SelectItem>
            <SelectItem value="STUDENT">Student</SelectItem>
            <SelectItem value="INSTRUCTOR">Instructor</SelectItem>
            <SelectItem value="ADMIN">Admin</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-danger-bg p-3 text-sm text-danger-fg">
          {error}
        </p>
      )}

      {notBuilt ? (
        <EmptyState
          title="Chưa có danh sách tài khoản"
          description="Máy chủ chưa hỗ trợ xem danh sách tài khoản. Vui lòng quay lại sau."
        />
      ) : loading ? (
        <p className="text-sm text-muted-foreground">Đang tải tài khoản…</p>
      ) : users.length === 0 && !error ? (
        <EmptyState title="Không có tài khoản phù hợp" />
      ) : (
        users.length > 0 && (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tên</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Vai trò</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead className="text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => {
                  const manageable = canManage(me?.id, u);
                  const busy = pendingId === u.id;
                  return (
                    <TableRow key={u.id}>
                      <TableCell className="font-medium">{u.name}</TableCell>
                      <TableCell>{u.email}</TableCell>
                      <TableCell>{ROLE_LABEL[u.role]}</TableCell>
                      <TableCell>
                        {u.locked ? (
                          <Badge variant="destructive">Đã khoá</Badge>
                        ) : (
                          <Badge variant="secondary">Hoạt động</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {manageable ? (
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => toggleRole(u)}
                            >
                              {u.role === 'INSTRUCTOR' ? 'Thu hồi Instructor' : 'Cấp Instructor'}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => setLockTarget(u)}
                            >
                              {u.locked ? 'Mở khoá' : 'Khoá'}
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {u.id === me?.id ? 'Tài khoản của bạn' : '—'}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )
      )}

      <ConfirmDialog
        open={lockTarget !== null}
        onOpenChange={(open) => !open && setLockTarget(null)}
        title={lockTarget?.locked ? 'Mở khoá tài khoản?' : 'Khoá tài khoản?'}
        description={
          lockTarget?.locked
            ? `${lockTarget.name} sẽ đăng nhập lại được.`
            : `${lockTarget?.name ?? ''} sẽ không đăng nhập được và phiên hiện tại bị chấm dứt.`
        }
        confirmLabel={lockTarget?.locked ? 'Mở khoá' : 'Khoá'}
        destructive={!lockTarget?.locked}
        onConfirm={confirmLock}
      />
    </div>
  );
}
