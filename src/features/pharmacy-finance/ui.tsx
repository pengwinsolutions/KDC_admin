'use client'
import { useCallback, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Minus } from 'lucide-react'
import { StatusBadge, type Tone } from '@/components/data/primitives'
import { Select } from '@/components/ui/select'
import { useResource } from '@/hooks/useResource'
import { saveBlob } from '@/lib/api/http'
import { errorText } from '@/lib/api/errors'
import { toDateInput } from '@/lib/format'
import { nowIso } from '@/lib/clock'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { listPharmacies } from '@/services/pharmacy.service'
import { pharmacyOptions } from '@/services/pharmacy-money.service'
import { can } from '@/store/session.store'
import { SETTLEMENT_STATUS_LABEL, type SettlementDirection, type SettlementStatus } from '@/services/pharmacy-money.service'

/** Shared bits of the Wave 5 finance screens (settlements, GST registers, KPIs, finance profile). */

const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Integer paise as ₹12,345.67 (signed with a true minus). */
export const paise = (p: number | null | undefined) => (p === null || p === undefined ? '—' : `${p < 0 ? '−' : ''}₹${inr2.format(Math.abs(p) / 100)}`)
/** Paise as a deduction: −₹12.00 (or — for zero). */
export const less = (p: number) => (p ? `−${paise(Math.abs(p))}` : paise(0))
/** Basis points as a percentage: 50 → 0.5%. */
export const bp = (n: number) => `${(n / 100).toString()}%`

export const SETTLEMENT_TONE: Record<SettlementStatus, Tone> = { draft: 'pending', approved: 'info', paid: 'success', void: 'neutral' }

export function SettlementStatusBadge({ status }: { status: SettlementStatus }) {
  return <StatusBadge label={SETTLEMENT_STATUS_LABEL[status] ?? status} tone={SETTLEMENT_TONE[status] ?? 'neutral'} />
}

/** Who pays whom: KDC+ → pharmacy (blue), pharmacy → KDC+ (amber), nothing to move. */
export function DirectionChip({ direction, className }: { direction: SettlementDirection; className?: string }) {
  const meta = {
    to_pharmacy: { label: 'KDC+ pays pharmacy', icon: ArrowUpRight, cls: 'bg-brand-50 text-brand-700' },
    to_kdc: { label: 'Pharmacy pays KDC+', icon: ArrowDownLeft, cls: 'bg-caution-50 text-caution-700' },
    none: { label: 'Nothing to pay', icon: Minus, cls: 'bg-ink-50 text-ink-500' },
  }[direction] ?? { label: direction, icon: Minus, cls: 'bg-ink-50 text-ink-500' }
  const Icon = meta.icon
  return (
    <span className={cn('inline-flex h-[22px] items-center gap-1 rounded-chip px-2 text-caption font-medium whitespace-nowrap', meta.cls, className)}>
      <Icon className="size-3.5" aria-hidden />
      {meta.label}
    </span>
  )
}

/** Active partner pharmacies (code + name), for pickers and filters. */
export function usePartners() {
  const fetcher = useCallback(async () => {
    if (can('pharmacy.view')) return listPharmacies({ page: 1, pageSize: 500 }).then((p) => p.rows.filter((r) => r.status === 'active').map((r) => ({ value: r.id, label: r.name })))
    // Finance roles have no pharmacy.view: the reports picker list instead.
    if (can('reports.view')) return pharmacyOptions().then((rows) => rows.map((r) => ({ value: r.code, label: r.name })))
    return []
  }, [])
  return useResource(fetcher, 'partners').data ?? []
}

export function PharmacyPicker({ value, onChange, allowAll, className }: { value: string; onChange: (code: string) => void; allowAll?: string; className?: string }) {
  const partners = usePartners()
  return <Select value={value} onValueChange={onChange} options={allowAll ? [{ value: '', label: allowAll }, ...partners] : partners} placeholder="Choose a pharmacy" ariaLabel="Pharmacy" className={cn('w-full sm:w-72', className)} />
}

/** Downloads a server file (PDF, CSV) with a busy flag; failures toast. */
export function useDownload() {
  const [busy, setBusy] = useState<string | null>(null)
  const run = useCallback(async (key: string, task: () => Promise<{ blob: Blob; name: string | null }>, fallbackName: string) => {
    setBusy(key)
    try {
      const f = await task()
      saveBlob(f.blob, f.name ?? fallbackName)
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(null)
    }
  }, [])
  return { busy, run }
}

/** Today in IST as YYYY-MM-DD, and the month as YYYY-MM. */
export const todayIst = () => toDateInput(nowIso())
export const thisMonth = () => todayIst().slice(0, 7)
export const shiftDays = (ymd: string, days: number) => {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
export const monthLabel = (ym: string) => new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ym}-01T00:00:00Z`))
/** "23 Nov – 29 Nov 2026" for a settlement period. */
export function periodLabel(start: string, end: string) {
  const f = (s: string, year: boolean) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(new Date(`${s}T00:00:00Z`))
  return `${f(start, start.slice(0, 4) !== end.slice(0, 4))} – ${f(end, true)}`
}
