'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, ArrowLeft, CheckSquare, PackageSearch, Search, ShieldAlert, Square, X } from 'lucide-react'
import { PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { count } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { InventoryRow } from '@/services/portal/inventory'
import { SEVERITY_SHORT, type RecallSeverity } from '@/services/portal/stock-control'
import { confirmAction } from '@/store/overlay.store'
import { ExpiryChip } from '../../inventory/shared'
import { useStoreCaps, useStoreScope } from '../store-scope'

const REASON_MAX = 500
const SEVERITIES: RecallSeverity[] = ['class_i', 'class_ii', 'class_iii']
const SEVERITY_HINT: Record<RecallSeverity, string> = {
  class_i: 'Serious harm or death is likely',
  class_ii: 'Temporary or reversible harm',
  class_iii: 'Unlikely to cause harm (e.g. damaged pack, label error)',
}

/** The reason the server stores: the reason, then the notes (one text field, at most 500 characters). */
const reasonText = (reason: string, notes: string) => [reason.trim(), notes.trim() ? `Notes: ${notes.trim()}` : ''].filter(Boolean).join('\n')

function FieldError({ id, messages }: { id: string; messages?: string[] }) {
  if (!messages?.length) return null
  return <p id={id} className="mt-1 text-caption text-critical-700">{messages[0]}</p>
}

/** Searches this store's own stock (medicines it holds). */
function StockSearch({ onPick }: { onPick: (m: InventoryRow) => void }) {
  const { inv } = useStoreScope()
  const [q, setQ] = useState('')
  const [found, setFound] = useState<{ q: string; rows: InventoryRow[]; error: string | null } | null>(null)
  const term = q.trim()
  useEffect(() => {
    if (term.length < 2) return
    let alive = true
    const t = setTimeout(() => {
      inv.listInventory({ q: term, page: 1, pageSize: 12 }).then(
        (r) => alive && setFound({ q: term, rows: r.rows, error: null }),
        (e) => alive && setFound({ q: term, rows: [], error: errorText(e) }),
      )
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [term, inv])
  const shown = found && found.q === term && term.length >= 2 ? found : null
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" />
        <Input id="recall-medicine" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your stock by medicine name or code" className="h-11 pl-9" autoComplete="off" autoFocus />
      </div>
      {term.length >= 2 ? (
        <ul className="mt-1 max-h-72 overflow-y-auto rounded-tile bg-white shadow-card ring-1 ring-ink-100" aria-label="Medicines in your stock">
          {!shown ? <li className="px-3 py-2 text-caption text-ink-400">Searching…</li> : null}
          {shown?.error ? <li className="px-3 py-2 text-caption text-critical-700">{shown.error}</li> : null}
          {shown && !shown.error && !shown.rows.length ? <li className="px-3 py-2 text-caption text-ink-400">Nothing in your stock matches “{term}”.</li> : null}
          {shown?.rows.map((m) => (
            <li key={m.medicineCode}>
              <button type="button" onClick={() => onPick(m)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-brand-50 focus-visible:bg-brand-50 focus-visible:outline-none">
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink-800">{m.name}</span>
                  <span className="tnum block truncate text-caption text-ink-400">{[m.medicineCode, m.pack, m.strength].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="tnum shrink-0 text-caption text-ink-500">{count(m.onHand)} on hand · {count(m.batches)} batch{m.batches === 1 ? '' : 'es'}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 flex items-center gap-2 text-caption text-ink-400"><PackageSearch className="size-4" aria-hidden />Type at least 2 letters. Only medicines your store holds are listed.</p>
      )}
    </div>
  )
}

/**
 * Partner portal → Recalls → New recall (inventory.approve; the KDC+ Store: pharmacy.approve): the
 * store withdraws batches of its own stock. The batches stop selling at once, open orders on them
 * move to other batches (FEFO) or are flagged for re-pick, and KDC+ is told. Can't be undone; the
 * store closes the recall once the stock has gone back.
 */
export function RecallFormScreen() {
  const router = useRouter()
  const { href, inv, stock } = useStoreScope()
  const caps = useStoreCaps()
  const [medicine, setMedicine] = useState<InventoryRow | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [severity, setSeverity] = useState<RecallSeverity | null>(null)
  const [reference, setReference] = useState('')
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState(false)
  const fetchItem = useCallback(() => (medicine ? inv.getInventoryItem(medicine.medicineCode) : Promise.resolve(null)), [inv, medicine])
  const item = useResource(fetchItem, medicine?.medicineCode ?? '')
  const batches = (item.data?.batches ?? []).filter((b) => b.status !== 'recalled')
  const chosen = batches.filter((b) => picked.includes(b.batchNo))
  const packs = chosen.reduce((t, b) => t + b.qtyOnHand, 0)
  const reserved = chosen.reduce((t, b) => t + b.qtyReserved, 0)
  const fullReason = reasonText(reason, notes)

  const toggle = (batchNo: string) => {
    setPicked((p) => (p.includes(batchNo) ? p.filter((x) => x !== batchNo) : [...p, batchNo]))
    setErrors((e) => ({ ...e, batchNumbers: [] }))
  }

  function validate() {
    const e: Record<string, string[]> = {}
    if (!medicine) e.medicineCode = ['Choose the medicine.']
    if (!picked.length) e.batchNumbers = ['Tick at least one batch.']
    if (reason.trim().length < 5) e.reason = ['Say why (at least 5 characters).']
    else if (fullReason.length > REASON_MAX) e.reason = [`Reason and notes together are at most ${REASON_MAX} characters (${fullReason.length} now).`]
    if (!severity) e.severity = ['Choose the recall class.']
    if (reference.trim().length > 80) e.reference = ['At most 80 characters.']
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (!validate() || !medicine || !severity) return
    confirmAction({
      title: `Recall ${picked.length} batch${picked.length === 1 ? '' : 'es'} of ${medicine.name}?`,
      description: `${SEVERITY_SHORT[severity]} · ${picked.join(', ')}. ${count(packs)} pack${packs === 1 ? '' : 's'} stop selling at once${reserved ? `; ${count(reserved)} reserved for open orders move to other batches where possible, the rest are flagged for re-pick` : ''}. KDC+ is told. These batch numbers can never be received again. This can’t be undone.`,
      confirmLabel: 'Issue recall',
      destructive: true,
      onConfirm: async () => {
        setBusy(true)
        try {
          const r = await stock.issueRecall({ medicineCode: medicine.medicineCode, batchNumbers: picked, reason: fullReason, severity, reference: reference.trim() || undefined })
          toast.success(`Recall ${r.code} issued: ${count(r.issued.packs)} packs blocked${r.issued.orders ? `, ${count(r.issued.orders)} order${r.issued.orders === 1 ? '' : 's'} to check` : ''}.`, { duration: 8000 })
          router.push(href(`/recalls/${encodeURIComponent(r.code)}`))
        } catch (e) {
          if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields)
          toast.error(errorText(e))
          setBusy(false)
          throw e
        }
      },
    })
  }

  const back = (
    <Link href={href('/recalls')} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
      <ArrowLeft className="size-3.5" />
      Recalls
    </Link>
  )
  if (!caps.countApprove) {
    return (
      <>
        {back}
        <PageHeader title="New recall" />
        <Panel><p className="text-body-sm text-ink-600">Issuing a recall needs the inventory approve permission. Ask your store owner.</p></Panel>
      </>
    )
  }
  return (
    <>
      {back}
      <PageHeader title="New recall" description="Withdraw batches of your own stock from sale, e.g. after a manufacturer or CDSCO notice, a damaged consignment or a quality complaint." />
      <form onSubmit={submit} noValidate className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Panel title="1. Medicine and batches">
            <div className="space-y-4">
              <div>
                <Label htmlFor="recall-medicine">Medicine</Label>
                <div className="mt-1.5">
                  {medicine ? (
                    <div className="flex items-center justify-between gap-3 rounded-tile bg-brand-50/50 px-3 py-2.5 ring-1 ring-brand-100">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-ink-900">{medicine.name}</div>
                        <div className="tnum truncate text-caption text-ink-500">{[medicine.medicineCode, medicine.pack, `${count(medicine.onHand)} on hand`].filter(Boolean).join(' · ')}</div>
                      </div>
                      <Button type="button" variant="ghost" size="sm" onClick={() => { setMedicine(null); setPicked([]) }}><X />Change</Button>
                    </div>
                  ) : (
                    <StockSearch onPick={(m) => { setMedicine(m); setPicked([]); setErrors((e) => ({ ...e, medicineCode: [] })) }} />
                  )}
                </div>
                <FieldError id="err-medicine" messages={errors.medicineCode} />
              </div>
              {medicine ? (
                <fieldset>
                  <legend className="text-body-sm font-medium text-ink-700">Batches to recall</legend>
                  {item.error ? (
                    <p className="mt-1.5 text-caption text-critical-700">{item.error}</p>
                  ) : !item.data ? (
                    <Skeleton className="mt-1.5 h-24 w-full" />
                  ) : !batches.length ? (
                    <p className="mt-1.5 text-caption text-ink-500">No batches of this medicine to recall (all are recalled already).</p>
                  ) : (
                    <ul className="mt-1.5 grid gap-2 sm:grid-cols-2" aria-describedby="err-batches">
                      {batches.map((b) => {
                        const on = picked.includes(b.batchNo)
                        return (
                          <li key={b.id}>
                            <button type="button" onClick={() => toggle(b.batchNo)} aria-pressed={on} className={cn('flex w-full items-start gap-3 rounded-tile p-3 text-left ring-1 transition-colors', on ? 'bg-critical-50 ring-critical-300' : 'bg-white ring-ink-100 hover:bg-ink-50')}>
                              {on ? <CheckSquare className="mt-0.5 size-4 shrink-0 text-critical-600" aria-hidden /> : <Square className="mt-0.5 size-4 shrink-0 text-ink-300" aria-hidden />}
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-1.5">
                                  <span className="tnum font-semibold text-ink-900">{b.batchNo}</span>
                                  {b.status === 'quarantined' ? <StatusBadge label="Quarantined" tone="pending" /> : null}
                                </span>
                                <span className="tnum mt-0.5 block text-caption text-ink-500">{count(b.qtyOnHand)} on hand{b.qtyReserved ? ` · ${count(b.qtyReserved)} reserved` : ''}{b.supplierName ? ` · ${b.supplierName}` : ''}</span>
                                <span className="mt-1 block"><ExpiryChip expiry={b.expiryDate} /></span>
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  <FieldError id="err-batches" messages={errors.batchNumbers} />
                </fieldset>
              ) : null}
            </div>
          </Panel>
          <Panel title="2. Why">
            <div className="space-y-4">
              <fieldset>
                <legend className="text-body-sm font-medium text-ink-700">Severity</legend>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-describedby="err-severity">
                  {SEVERITIES.map((s) => (
                    <label key={s} className={cn('cursor-pointer rounded-tile p-3 ring-1 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-200', severity === s ? (s === 'class_i' ? 'bg-critical-50 ring-critical-400' : s === 'class_ii' ? 'bg-caution-50 ring-caution-400' : 'bg-brand-50 ring-brand-300') : 'bg-white ring-ink-100 hover:bg-ink-50')}>
                      <input type="radio" name="severity" value={s} checked={severity === s} onChange={() => { setSeverity(s); setErrors((e) => ({ ...e, severity: [] })) }} className="sr-only" />
                      <span className="block font-semibold text-ink-800">{SEVERITY_SHORT[s]}</span>
                      <span className="block text-caption text-ink-500">{SEVERITY_HINT[s]}</span>
                    </label>
                  ))}
                </div>
                <FieldError id="err-severity" messages={errors.severity} />
              </fieldset>
              <div>
                <Label htmlFor="recall-reason">Reason</Label>
                <Textarea id="recall-reason" value={reason} onChange={(e) => { setReason(e.target.value); setErrors((x) => ({ ...x, reason: [] })) }} rows={3} className="mt-1.5" placeholder="e.g. Manufacturer recall: dissolution failure in stability testing" aria-describedby="err-reason" />
                <FieldError id="err-reason" messages={errors.reason} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="recall-ref">Notice reference <span className="font-normal text-ink-400">(optional)</span></Label>
                  <Input id="recall-ref" value={reference} onChange={(e) => { setReference(e.target.value); setErrors((x) => ({ ...x, reference: [] })) }} maxLength={80} className="mt-1.5" placeholder="CDSCO / manufacturer notice no." aria-describedby="err-ref" />
                  <FieldError id="err-ref" messages={errors.reference} />
                </div>
              </div>
              <div>
                <Label htmlFor="recall-notes">Notes <span className="font-normal text-ink-400">(optional)</span></Label>
                <Textarea id="recall-notes" value={notes} onChange={(e) => { setNotes(e.target.value); setErrors((x) => ({ ...x, reason: [] })) }} rows={2} className="mt-1.5" placeholder="e.g. Stock kept aside in the quarantine rack; distributor informed" />
                <p className={cn('tnum mt-1 text-right text-caption', fullReason.length > REASON_MAX ? 'text-critical-700' : 'text-ink-400')}>{fullReason.length} / {REASON_MAX}</p>
              </div>
            </div>
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Summary">
            {medicine && chosen.length ? (
              <div className="rounded-tile bg-critical-50/60 p-3 ring-1 ring-critical-100">
                <div className="flex items-center gap-2 font-semibold text-ink-900"><ShieldAlert className="size-4 text-critical-600" aria-hidden />{medicine.name}</div>
                <div className="tnum mt-1 text-caption text-ink-600">{chosen.map((b) => b.batchNo).join(', ')}</div>
                <dl className="tnum mt-3 grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-tile bg-white px-2 py-2 ring-1 ring-ink-100"><dt className="text-[11px] font-semibold uppercase tracking-[.06em] text-ink-400">Packs blocked</dt><dd className="font-display text-title-sm font-bold text-critical-700">{count(packs)}</dd></div>
                  <div className="rounded-tile bg-white px-2 py-2 ring-1 ring-ink-100"><dt className="text-[11px] font-semibold uppercase tracking-[.06em] text-ink-400">Reserved</dt><dd className="font-display text-title-sm font-bold text-caution-700">{count(reserved)}</dd></div>
                </dl>
                {severity ? <p className="mt-2 text-caption text-ink-500">{SEVERITY_SHORT[severity]}: {SEVERITY_HINT[severity]}</p> : null}
              </div>
            ) : (
              <p className="text-caption text-ink-400">Choose a medicine and tick its batches to see what stops selling.</p>
            )}
            <ul className="mt-4 space-y-2 text-body-sm text-ink-600">
              <li className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-critical-600" /><span>The batches become <i>recalled</i> at once: never sold, reserved, packed or delivered again.</span></li>
              <li className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-caution-600" /><span>Open orders on them move to your other batches where stock allows; the rest are flagged for re-pick.</span></li>
              <li className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-ink-400" /><span>KDC+ is notified. Return the stock to the supplier from the recall, then close it.</span></li>
            </ul>
          </Panel>
          <div className="flex gap-2 xl:flex-col">
            <Button type="submit" variant="destructive" disabled={busy} className="flex-1 xl:flex-none">{busy ? 'Issuing…' : 'Review and issue'}</Button>
            <Button type="button" variant="secondary" asChild className="flex-1 xl:flex-none"><Link href={href('/recalls')}>Cancel</Link></Button>
          </div>
        </div>
      </form>
    </>
  )
}
