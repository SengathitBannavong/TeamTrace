import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RETURN_REASON, isValidReturnReason } from '@/lib/task';

type ReturnTaskDialogProps = {
  taskTitle: string | null;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (reason: string) => void;
};

export function ReturnTaskDialog({
  taskTitle,
  busy,
  onOpenChange,
  onSubmit,
}: ReturnTaskDialogProps) {
  return (
    <Dialog open={taskTitle !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Trả lại Task</DialogTitle>
          <DialogDescription>
            "{taskTitle}" sẽ về In Progress. Người thực hiện nhận được lý do bạn ghi dưới đây.
          </DialogDescription>
        </DialogHeader>
        {taskTitle !== null && (
          <ReasonForm busy={busy} onCancel={() => onOpenChange(false)} onSubmit={onSubmit} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReasonForm({
  busy,
  onCancel,
  onSubmit,
}: {
  busy: boolean;
  onCancel: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const length = reason.trim().length;
  const valid = isValidReturnReason(reason);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit(reason.trim());
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="return-reason">Lý do trả lại</Label>
        <Textarea
          id="return-reason"
          rows={4}
          value={reason}
          maxLength={RETURN_REASON.max}
          aria-invalid={reason.length > 0 && !valid}
          aria-describedby="return-reason-hint"
          onChange={(e) => setReason(e.target.value)}
        />
        <div
          id="return-reason-hint"
          className="flex justify-between gap-2 text-xs text-muted-foreground"
        >
          <span>
            Từ {RETURN_REASON.min} đến {RETURN_REASON.max} ký tự.
          </span>
          <span aria-live="polite">
            {length}/{RETURN_REASON.max}
          </span>
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Huỷ
        </Button>
        <Button type="submit" disabled={!valid || busy}>
          {busy ? 'Đang gửi…' : 'Trả lại'}
        </Button>
      </DialogFooter>
    </form>
  );
}
