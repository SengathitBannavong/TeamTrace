import { Info } from 'lucide-react';
import { cn } from 'cn';

export const AI_NOTICE_TEXT =
  'Kết quả chỉ mang tính hỗ trợ. Cờ là yêu cầu xem xét, không phải kết luận. Giảng viên quyết định sau khi xem dữ liệu.';

// UI-R2: no close button on purpose; every screen that shows a flag must keep it visible.
export function AiNotice({
  children = AI_NOTICE_TEXT,
  className,
}: {
  children?: string;
  className?: string;
}) {
  return (
    <div
      role="note"
      className={cn(
        'flex items-start gap-2 rounded-lg border border-primary-200 bg-primary-50 px-3 py-2 text-sm text-accent-foreground',
        className,
      )}
    >
      <Info className="mt-0.5 size-4 shrink-0" />
      <p>{children}</p>
    </div>
  );
}
