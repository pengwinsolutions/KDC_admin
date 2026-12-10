'use client'
import { useCallback, useState } from 'react'
import { CheckCircle2, Clock4, PackagePlus, PillBottle, XCircle } from 'lucide-react'
import { EmptyState, ErrorState, PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { count, dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { listMyMedicineRequests, medicineCategories, requestMedicine, type MedicineDetails, type MedicineRequest, type MedicineRequestStatus } from '@/services/medicine-requests.service'
import { openForm, type FieldValue } from '@/store/overlay.store'
import { medicineFields, toDetails, toInitial } from '../medicine-requests/form'
import { CountTabs } from '../kdc-store/ui'
import { useCan } from './wave5-ui'

type Tab = 'pending' | 'approved' | 'rejected' | ''
const TABS: { key: Tab; label: string }[] = [
  { key: 'pending', label: 'Waiting for KDC+' },
  { key: 'approved', label: 'Added' },
  { key: 'rejected', label: 'Declined' },
  { key: '', label: 'All' },
]
const STATUS: Record<MedicineRequestStatus, { label: string; tone: 'pending' | 'success' | 'danger'; Icon: typeof Clock4 }> = {
  pending: { label: 'Waiting for KDC+', tone: 'pending', Icon: Clock4 },
  approved: { label: 'Added to catalogue', tone: 'success', Icon: CheckCircle2 },
  rejected: { label: 'Declined', tone: 'danger', Icon: XCircle },
}

/** Opens the "request a medicine" form (`prefill`: what is already known, e.g. from an import sheet); `done` after it is sent. */
export async function askForMedicine(done?: () => void, prefill?: Partial<MedicineDetails>) {
  let categories: { slug: string; name: string }[] = []
  try {
    categories = await medicineCategories()
  } catch (e) {
    toast.error(errorText(e))
    return
  }
  openForm<Record<string, FieldValue>>({
    title: 'Request a new medicine',
    description: 'For a medicine that isn’t in the KDC+ catalogue yet. KDC+ checks the details and adds it (usually within a working day); then you can receive stock and sell it.',
    fields: medicineFields(categories, { label: 'Note for KDC+ (optional)', placeholder: 'e.g. Patients ask for it every week; supplied by Om Sai Medical Agencies' }),
    initial: prefill ? { ...toInitial(prefill), rxRequired: Boolean(prefill.rxRequired) } : { rxRequired: false },
    submitLabel: 'Send to KDC+',
    onSubmit: async (v) => {
      await act(() => requestMedicine({ ...toDetails(v), note: String(v.note ?? '').trim() || undefined }), 'Sent to KDC+ for review')
      done?.()
    },
  })
}

/**
 * Partner portal → Medicine requests: medicines this store asked KDC+ to add to the shared
 * catalogue, and what KDC+ decided. Asking needs inventory.edit.
 */
export function MedicineRequestsScreen() {
  const { can } = useCan()
  const [tab, setTab] = useState<Tab>('pending')
  const [tick, setTick] = useState(0)
  const fetcher = useCallback(() => listMyMedicineRequests({ status: tab, limit: 100 }), [tab])
  const res = useResource(fetcher, `${tab}:${tick}`, { keepOnError: true })
  const rows = res.data?.rows ?? []
  return (
    <>
      <PageHeader
        title="Medicine requests"
        description="Can’t find a medicine when receiving stock? Ask KDC+ to add it to the catalogue. Patients see it in the KDC+ app only after KDC+ adds it; then every partner pharmacy can stock and sell it."
        actions={can('inventory.edit') ? <Button onClick={() => void askForMedicine(() => { setTab('pending'); setTick((n) => n + 1) })}><PackagePlus />Request a medicine</Button> : null}
      />
      <CountTabs<Tab> label="Requests" value={tab} onChange={setTab} tabs={TABS.map((t) => ({ ...t, count: t.key === tab && res.data ? res.data.total : null }))} />
      {res.error && !res.data ? (
        <ErrorState message={res.error} onRetry={res.reload} />
      ) : !res.data ? (
        <div className="grid gap-3 lg:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-32 w-full rounded-card" />)}</div>
      ) : !rows.length ? (
        <div className="rounded-card bg-white shadow-tile"><EmptyState title={tab === 'pending' ? 'Nothing waiting' : 'No requests'} body="Medicines you ask KDC+ to add appear here with KDC+’s decision." /></div>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">{rows.map((r) => <RequestCard key={r.code} r={r} />)}</ul>
      )}
    </>
  )
}

function RequestCard({ r }: { r: MedicineRequest }) {
  const s = STATUS[r.status]
  const d = r.details
  return (
    <li className="flex flex-col rounded-card bg-white p-4 shadow-tile ring-1 ring-ink-100">
      <div className="flex items-start gap-3">
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-tile', r.status === 'approved' ? 'bg-vital-50 text-vital-700' : r.status === 'rejected' ? 'bg-critical-50 text-critical-600' : 'bg-caution-50 text-caution-700')}><PillBottle className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-display text-title-sm font-bold text-ink-900">{r.name}</p>
            <StatusBadge label={s.label} tone={s.tone} />
          </div>
          <p className="tnum text-caption text-ink-500">{[r.pack, d.brand, d.strength].filter(Boolean).join(' · ')}</p>
          <p className="tnum text-caption text-ink-400">{r.code} · asked {dateTime(r.createdAt)}{r.requestedBy ? ` by ${r.requestedBy}` : ''}</p>
        </div>
        <div className="tnum shrink-0 text-right">
          <p className="text-body-sm font-semibold text-ink-900">₹{count(d.price)}</p>
          <p className="text-caption text-ink-400">MRP ₹{count(d.mrp)}</p>
        </div>
      </div>
      {r.status === 'approved' && r.medicineCode ? <p className="mt-3 rounded-tile bg-vital-50 px-3 py-2 text-caption text-vital-800">Added as <span className="tnum font-semibold">{r.medicineCode}</span>. You can now receive stock against it.{r.review?.note ? ` KDC+: ${r.review.note}` : ''}</p> : null}
      {r.status === 'rejected' ? <p className="mt-3 rounded-tile bg-critical-50 px-3 py-2 text-caption text-critical-800">KDC+: {r.review?.note ?? 'Declined'}</p> : null}
      {r.note ? <p className="mt-2 text-caption text-ink-500">Your note: {r.note}</p> : null}
    </li>
  )
}
