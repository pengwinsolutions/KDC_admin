import { cn } from '@/lib/utils'

/** A received / ordered bar. The numbers are in the label (and usually next to it), not only in the colour. */
export function Progress({ value, max, label, className }: { value: number; max: number; label: string; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const done = max > 0 && value >= max
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)} aria-valuetext={`${value} of ${max}`} className={cn('h-2 w-full overflow-hidden rounded-full bg-ink-50', className)}>
      <div className={cn('h-full rounded-full transition-[width]', done ? 'bg-vital-600' : value > 0 ? 'bg-caution-500' : 'bg-ink-200')} style={{ width: `${pct}%` }} />
    </div>
  )
}
