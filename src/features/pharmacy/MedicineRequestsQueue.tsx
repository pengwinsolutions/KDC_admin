'use client'
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { BadgeCheck, PillBottle, Store, XCircle } from 'lucide-react'
import { EmptyState, ErrorState, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { count, dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { approveMedicineRequest, listMedicineRequests, medicineCategories, rejectMedicineRequest, type MedicineRequest, type MedicineRequestStatus } from '@/services/medicine-requests.service'
import { openForm, type FieldValue } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import { toast } from 'sonner'
import { medicineFields, toDetails, toInitial } from '../medicine-requests/form'
import { partnerHref } from './PartnerSheet'

const PAGE_SIZE = 50

const SCHEDULE: Record<string, string> = { otc: 'OTC', H: 'Sch. H', H1: 'Sch. H1', X: 'Sch. X', G: 'Sch. G' }

/** Pharmacy approvals → New medicines: pharmacies' requests to add a medicine to the KDC+ catalogue. */
export function MedicineRequestsQueue({ signal, done }: { signal: number; done: () => void }) {
  const [status, setStatusState] = useState<MedicineRequestStatus>('pending')
  const [page, setPage] = useState(1)
  const setStatus = (v: MedicineRequestStatus) => {
    setStatusState(v)
    setPage(1)
  }
  const fetcher = useCallback(() => listMedicineRequests({ status, page, limit: PAGE_SIZE }), [status, page])
  const res = useResource(fetcher, `${status}:${page}:${signal}`, { keepOnError: true })
  const rows = res.data?.rows ?? []
  const pages = res.data ? Math.max(1, Math.ceil(res.data.total / PAGE_SIZE)) : 1
  // A decision can empty the last page: step back to the one before.
  const last = res.data && !rows.length && page > 1
  return (
    <section className="overflow-hidden rounded-card bg-white shadow-tile ring-1 ring-ink-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 bg-gradient-to-b from-ink-50/70 to-white px-5 py-4">
        <div className="min-w-0 max-w-[720px]">
          <h2 className="flex flex-wrap items-center gap-2 font-display text-title-sm font-bold text-ink-900">
            New medicines
            {res.data ? <span className="tnum rounded-chip bg-brand-50 px-2 py-0.5 text-caption font-bold text-brand-700 ring-1 ring-brand-100">{count(res.data.total)}</span> : null}
          </h2>
          <p className="mt-0.5 text-caption text-ink-500">Medicines partner pharmacies asked to add to the shared KDC+ catalogue. Check the composition, pack, MRP, GST, HSN and schedule (correct anything in the review form), then add it for every pharmacy or decline with a reason.</p>
        </div>
        <div className="w-44 shrink-0">
          <Select value={status} onValueChange={(v) => setStatus(v as MedicineRequestStatus)} ariaLabel="Status" options={[{ value: 'pending', label: 'Waiting' }, { value: 'approved', label: 'Added' }, { value: 'rejected', label: 'Declined' }]} />
        </div>
      </header>
      <div className="p-4 sm:p-5">
        {res.error && !res.data ? (
          <ErrorState message={res.error} onRetry={res.reload} />
        ) : !res.data ? (
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-44 w-full rounded-card" />)}</div>
        ) : last ? (
          <div className="py-6 text-center">
            <Button variant="secondary" onClick={() => setPage(pages)}>Back to page {count(pages)}</Button>
          </div>
        ) : !rows.length ? (
          <EmptyState title={status === 'pending' ? 'No medicines waiting' : status === 'approved' ? 'Nothing added yet' : 'Nothing declined'} body="Pharmacies ask for medicines missing from the catalogue from their portal’s Medicine requests page." />
        ) : (
          <>
            <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">{rows.map((r) => <RequestCard key={r.code} r={r} done={done} />)}</ul>
            {pages > 1 ? (
              <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3">
                <p className="tnum text-caption text-ink-500">
                  {count((page - 1) * PAGE_SIZE + 1)}–{count((page - 1) * PAGE_SIZE + rows.length)} of {count(res.data.total)}
                </p>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setPage((n) => Math.max(1, n - 1))} disabled={page <= 1 || res.loading}>Previous</Button>
                  <span className="tnum text-caption text-ink-500">Page {count(page)} of {count(pages)}</span>
                  <Button size="sm" variant="secondary" onClick={() => setPage((n) => Math.min(pages, n + 1))} disabled={page >= pages || res.loading}>Next</Button>
                </div>
              </nav>
            ) : null}
          </>
        )}
      </div>
    </section>
  )
}

function RequestCard({ r, done }: { r: MedicineRequest; done: () => void }) {
  const d = r.details
  const decide = can('pharmacy.approve') && r.status === 'pending'
  const review = async () => {
    let categories: { slug: string; name: string }[] = []
    try {
      categories = await medicineCategories()
    } catch (e) {
      toast.error(errorText(e))
      return
    }
    openForm<Record<string, FieldValue>>({
      title: `Add ${r.name} to the catalogue`,
      description: `Requested by ${r.pharmacy.name}. Correct anything that is wrong; the medicine is created for every pharmacy and ${r.pharmacy.name} is told.`,
      fields: medicineFields(categories, { label: 'Note to the pharmacy (optional)', placeholder: 'e.g. Selling price set to ₹118 as per KDC+ pricing' }),
      initial: toInitial(d),
      submitLabel: 'Add to catalogue',
      onSubmit: async (v) => {
        await act(() => approveMedicineRequest(r.code, { ...toDetails(v), note: String(v.note ?? '').trim() || undefined }), `${String(v.name)} added to the catalogue`)
        done()
      },
    })
  }
  const decline = () =>
    openForm<{ note: string }>({
      title: `Decline ${r.name}?`,
      description: `${r.pharmacy.name} sees the reason and can ask again with corrected details.`,
      fields: [{ name: 'note', label: 'Reason', type: 'textarea', required: true, full: true, placeholder: 'e.g. Already in the catalogue as Shelcal 500 (KDC-MD-…), or a banned fixed-dose combination', validate: (v) => { const n = String(v ?? '').trim().length; return n < 3 ? 'At least 3 characters.' : n > 500 ? 'At most 500 characters.' : undefined } }],
      submitLabel: 'Decline',
      onSubmit: async (v) => {
        await act(() => rejectMedicineRequest(r.code, v.note), 'Request declined')
        done()
      },
    })
  const facts: [string, string][] = [
    ['MRP', `₹${count(d.mrp)}`],
    ['Selling', `₹${count(d.price)}`],
    ['GST', d.gstRate === null || d.gstRate === undefined ? '—' : `${d.gstRate}%`],
    ['HSN', d.hsnCode || '—'],
  ]
  return (
    <li className="flex flex-col overflow-hidden rounded-card bg-white shadow-tile ring-1 ring-ink-100 transition-shadow hover:shadow-card">
      <div className="flex items-start gap-3.5 p-4 pb-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-tile bg-gradient-to-br from-brand-50 to-brand-100 text-brand-600 ring-1 ring-brand-100 ring-inset"><PillBottle className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-display text-title-sm font-bold text-ink-900">{r.name}</p>
            {d.rxRequired ? <StatusBadge label="Rx" tone="danger" /> : <StatusBadge label="OTC" tone="neutral" />}
            {d.schedule && d.schedule !== 'otc' ? <StatusBadge label={SCHEDULE[d.schedule] ?? d.schedule} tone="pending" /> : null}
            {r.status !== 'pending' ? <StatusBadge label={r.status === 'approved' ? 'Added' : 'Declined'} tone={r.status === 'approved' ? 'success' : 'danger'} /> : null}
          </div>
          <p className="text-body-sm text-ink-700">{d.generic}</p>
          <p className="tnum text-caption text-ink-500">{[r.pack, d.strength, d.brand, d.manufacturer].filter(Boolean).join(' · ')}</p>
          <Link href={partnerHref(r.pharmacy.code)} className="mt-1 inline-flex items-center gap-1.5 text-caption font-medium text-brand-700 hover:underline"><Store className="size-3.5" aria-hidden />{r.pharmacy.name}</Link>
        </div>
      </div>
      <dl className="mx-4 grid grid-cols-4 gap-px overflow-hidden rounded-tile bg-ink-100 ring-1 ring-ink-100">
        {facts.map(([k, v]) => (
          <div key={k} className="bg-ink-50/70 px-3 py-2">
            <dt className="text-[11px] font-semibold uppercase tracking-[.06em] text-ink-400">{k}</dt>
            <dd className="tnum truncate text-body-sm font-semibold text-ink-900">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="space-y-1 px-4 pt-3 text-caption text-ink-500">
        <p>{r.code} · asked {dateTime(r.createdAt)}{r.requestedBy ? ` by ${r.requestedBy}` : ''}</p>
        {r.note ? <p className="text-ink-700">“{r.note}”</p> : null}
        {r.status === 'approved' && r.medicineCode ? <p className="text-vital-700">Added as {r.medicineCode}{r.review?.note ? `: ${r.review.note}` : ''}</p> : null}
        {r.status === 'rejected' ? <p className="text-critical-700">Declined: {r.review?.note}</p> : null}
      </div>
      <div className="h-3" />
      {decide ? (
        <div className="mt-auto flex flex-wrap items-center justify-end gap-2 border-t border-ink-100 bg-ink-50/40 px-4 py-3">
          <Button size="sm" variant="destructive-soft" onClick={decline}><XCircle />Decline</Button>
          <Button size="sm" variant="success" onClick={() => void review()}><BadgeCheck />Review &amp; add</Button>
        </div>
      ) : null}
    </li>
  )
}
