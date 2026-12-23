import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { gitApi, type EmailClaim, type UnattributedEmail } from '@/api/git';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDate } from '@/lib/date';

const STATUS: Record<EmailClaim['status'], string> = {
  PENDING: 'Đang chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
};

// UC12, UC33: commits whose author email matches no linked GitHub account.
export function UnattributedCommitsCard({ groupId }: { groupId: string }) {
  const { user } = useAuth();
  const [emails, setEmails] = useState<UnattributedEmail[]>([]);
  const [claims, setClaims] = useState<EmailClaim[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      Promise.all([gitApi.listUnattributed(groupId), gitApi.listClaims(groupId)])
        .then(([unattributed, listed]) => {
          setEmails(unattributed.emails);
          setClaims(listed.claims);
        })
        .catch((err: unknown) => setError(message(err))),
    [groupId],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function act(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      toast.success(done);
    } catch (err) {
      setError(message(err));
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  if (emails.length === 0 && claims.length === 0 && !error) return null;
  const pendingMine = new Set(
    claims.filter((c) => c.status === 'PENDING' && c.userId === user?.id).map((c) => c.email),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Commit chưa xác định tác giả</CardTitle>
        <p className="text-sm text-muted-foreground">
          Email của các commit này không khớp tài khoản GitHub nào đã liên kết. Commit chỉ được tính
          cho một Student sau khi yêu cầu nhận được duyệt, từ lần phân tích kế tiếp.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <p role="alert" className="text-sm text-danger-fg">
            {error}
          </p>
        )}
        {emails.length > 0 && (
          <ul className="divide-y">
            {emails.map((item) => (
              <li
                key={item.email}
                className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm"
              >
                <span className="min-w-0">
                  <span className="block font-medium break-all">{item.email}</span>
                  <span className="text-muted-foreground">
                    {item.commits} commit · {item.linesChanged} dòng · {formatDate(item.firstDay)} –{' '}
                    {formatDate(item.lastDay)}
                  </span>
                </span>
                {user?.role === 'STUDENT' && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || pendingMine.has(item.email)}
                    onClick={() =>
                      void act(
                        () => gitApi.claimEmail(groupId, item.email),
                        'Đã gửi yêu cầu nhận commit.',
                      )
                    }
                  >
                    {pendingMine.has(item.email) ? 'Đang chờ duyệt' : 'Đây là commit của tôi'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {claims.length > 0 && (
          <section className="space-y-2 border-t pt-4">
            <h3 className="text-sm font-semibold">Yêu cầu nhận commit</h3>
            <ul className="divide-y">
              {claims.map((claim) => (
                <li
                  key={claim.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm"
                >
                  <span className="min-w-0 break-all">
                    <strong>{claim.userName}</strong> · {claim.email}
                  </span>
                  {claim.canDecide ? (
                    <span className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void act(
                            () => gitApi.decideClaim(claim.id, 'approve'),
                            'Đã duyệt yêu cầu nhận commit.',
                          )
                        }
                      >
                        Duyệt
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void act(
                            () => gitApi.decideClaim(claim.id, 'reject'),
                            'Đã từ chối yêu cầu nhận commit.',
                          )
                        }
                      >
                        Từ chối
                      </Button>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{STATUS[claim.status]}</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  );
}

const message = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Không thể kết nối máy chủ. Hãy thử lại.';
