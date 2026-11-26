'use client'
import { StatusBadge, type Tone } from '@/components/data/primitives'
import { cn } from '@/lib/utils'
import type { RecallProgress, RecallSeverity, RecallStatus } from '@/services/recalls.service'

export const SEVERITY_TONE: Record<RecallSeverity, Tone> = { class_i: 'danger', class_ii: 'pending', class_iii: 'info' }

export function SeverityBadge({ severity, label }: { severity: RecallSeverity; label: string }) {
  return <StatusBadge label={label} tone={SEVERITY_TONE[severity] ?? 'neutral'} />
}

export function RecallStatusBadge({ status }: { status: RecallStatus }) {
  return <StatusBadge label={status === 'active' ? 'Active' : 'Closed'} tone={status === 'active' ? 'danger' : 'neutral'} />
}

/** "x / y acknowledged" with a thin bar. */
export function AckMeter({ progress, className }: { progress: Pick<RecallProgress, 'pharmacies' | 'acknowledged'>; className?: string }) {
  const { pharmacies, acknowledged } = progress
  const pct = pharmacies ? Math.round((acknowledged / pharmacies) * 100) : 0
  const done = pharmacies > 0 && acknowledged === pharmacies
  return (
    <div className={cn('min-w-[96px]', className)} title={pharmacies ? `${acknowledged} of ${pharmacies} pharmacies acknowledged` : 'No pharmacy held these batches'}>
      <div className="tnum text-body-sm text-ink-700">
        {pharmacies ? <><span className={cn('font-medium', done ? 'text-vital-700' : 'text-ink-800')}>{acknowledged}</span> / {pharmacies}</> : <span className="text-ink-300">—</span>}
      </div>
      {pharmacies ? (
        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-ink-50" aria-hidden>
          <div className={cn('h-full rounded-full', done ? 'bg-vital-500' : 'bg-caution-500')} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
    </div>
  )
}

/** Batch numbers as compact chips (first few, then "+n"). */
export function BatchChips({ batches, max = 3 }: { batches: string[]; max?: number }) {
  const shown = batches.slice(0, max)
  return (
    <div className="flex flex-wrap gap-1" title={batches.join(', ')}>
      {shown.map((b) => <span key={b} className="tnum rounded bg-ink-50 px-1.5 py-0.5 text-caption font-medium text-ink-700">{b}</span>)}
      {batches.length > max ? <span className="text-caption text-ink-400">+{batches.length - max}</span> : null}
    </div>
  )
}
