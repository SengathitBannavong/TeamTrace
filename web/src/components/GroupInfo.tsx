import { useState, type FormEvent } from 'react';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import { ApiError } from '@/api/client';
import { groupApi, type GroupInfo as Info } from '@/api/groups';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

/** UC06: the topic, short description and document link of a Group; nothing when all are empty. `short` cuts the description for a list. */
export function GroupInfo({ group, short = false }: { group: Info; short?: boolean }) {
  if (!group.topic && !group.description && !group.documentUrl) return null;
  return (
    <div className="space-y-1 text-sm">
      {group.topic && <p className="text-base font-medium wrap-anywhere">{group.topic}</p>}
      {group.description && (
        <p
          className={cn(
            'whitespace-pre-line wrap-anywhere text-secondary-foreground',
            short && 'line-clamp-2',
          )}
        >
          {group.description}
        </p>
      )}
      {group.documentUrl && (
        <a
          href={group.documentUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-primary hover:underline"
        >
          Tài liệu <ExternalLink className="size-3.5" aria-hidden />
        </a>
      )}
    </div>
  );
}

type DialogProps = {
  group: Info & { id: string; name: string };
  onClose: () => void;
  onSaved: () => void;
};

export function GroupInfoDialog({ group, onClose, onSaved }: DialogProps) {
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? '').trim();
    setBusy(true);
    try {
      await groupApi.update(group.id, {
        name: text('name'),
        topic: text('topic'),
        description: text('description'),
        documentUrl: text('documentUrl'),
      });
      toast.success('Đã lưu thông tin Group.');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Không thể lưu thông tin Group.');
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <form className="space-y-4 text-sm" onSubmit={(event) => void save(event)}>
          <DialogHeader>
            <DialogTitle>Thông tin Group</DialogTitle>
            <DialogDescription>
              Mọi người trong Project đều xem được. Chỉ tên Group là bắt buộc.
            </DialogDescription>
          </DialogHeader>
          <label className="block space-y-1">
            <span>Tên Group</span>
            <Input name="name" required maxLength={100} defaultValue={group.name} />
          </label>
          <label className="block space-y-1">
            <span>Tên đề tài</span>
            <Input name="topic" maxLength={200} defaultValue={group.topic ?? ''} />
          </label>
          <label className="block space-y-1">
            <span>Mô tả ngắn</span>
            <Textarea
              name="description"
              rows={3}
              maxLength={1000}
              defaultValue={group.description ?? ''}
            />
          </label>
          <label className="block space-y-1">
            <span>Liên kết tài liệu</span>
            <Input
              name="documentUrl"
              type="url"
              pattern="https?://.+"
              title="Liên kết bắt đầu bằng http:// hoặc https://"
              maxLength={2048}
              placeholder="https://docs.google.com/…"
              defaultValue={group.documentUrl ?? ''}
            />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Đang lưu…' : 'Lưu'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
