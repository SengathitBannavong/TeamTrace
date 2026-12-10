import { cn } from 'cn';
import { barPercent, FAIR_SHARE, formatIndicator, meetsThreshold } from '@/lib/indicator';

type IndicatorBarProps = {
  label: string;
  value: number;
  k: number;
  onClick?: () => void;
};

export function IndicatorBar({ label, value, k, onClick }: IndicatorBarProps) {
  const ok = meetsThreshold(value, k);
  const body = (
    <>
      <span className="w-40 shrink-0 text-left text-sm">{label}</span>
      <span className="relative h-2.5 flex-1 rounded-full bg-(--chart-track)">
        <span
          className={cn('absolute inset-y-0 left-0 rounded-full', ok ? 'bg-chart-1' : 'bg-chart-2')}
          style={{ width: `${barPercent(value)}%` }}
        />
        <span
          className="absolute -inset-y-1 border-l border-dashed border-muted-foreground"
          style={{ left: `${barPercent(k)}%` }}
        />
        <span
          className="absolute -inset-y-1 border-l-2 border-foreground"
          style={{ left: `${barPercent(FAIR_SHARE)}%` }}
        />
      </span>
      <span
        className={cn(
          'w-12 shrink-0 text-right font-mono text-[13px]',
          ok ? 'text-info-fg' : 'text-warning-fg',
        )}
      >
        {formatIndicator(value)}
      </span>
    </>
  );
  const row = 'flex w-full items-center gap-3 py-1';
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(row, 'rounded-md hover:bg-muted')}>
      {body}
    </button>
  ) : (
    <div className={row}>{body}</div>
  );
}
