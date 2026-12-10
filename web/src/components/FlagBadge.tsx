import { cn } from 'cn';
import { flagView, type FlagState, type FlagTone, type FlagViewer } from '@/lib/flag';

const TONE: Record<FlagTone, string> = {
  amber: 'bg-warning-bg text-warning-fg border-warning-border',
  red: 'bg-danger-bg text-danger-fg border-danger-border',
  gray: 'bg-secondary text-secondary-foreground border-border',
};

export function FlagBadge({
  state,
  viewer = 'instructor',
  className,
}: {
  state: FlagState;
  viewer?: FlagViewer;
  className?: string;
}) {
  const v = flagView(state, viewer);
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
        TONE[v.tone],
        v.dashed && 'border-dashed',
        className,
      )}
    >
      {v.label}
    </span>
  );
}
