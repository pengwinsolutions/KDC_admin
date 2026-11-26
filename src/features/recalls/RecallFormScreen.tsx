'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, ArrowLeft, Search, X } from 'lucide-react'
import { PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { ApiError, errorText } from '@/lib/api/errors'
import { count } from '@/lib/format'
import { cn } from '@/lib/utils'
import { listMedicines } from '@/services/medicines.service'
import { issueRecall, SEVERITY_HINT, SEVERITY_LABEL, type RecallSeverity } from '@/services/recalls.service'
import { can } from '@/store/session.store'
import { confirmAction } from '@/store/overlay.store'
import type { Medicine } from '@/types'
import { recallHref, RECALLS_ROOT } from './RecallsScreen'

const MAX_BATCHES = 50
const REASON_MAX = 500
const SEVERITIES: RecallSeverity[] = ['class_i', 'class_ii', 'class_iii']

/** Splits pasted / typed text into upper-cased batch numbers (commas, spaces, new lines, semicolons). */
const splitBatches = (s: string) => s.split(/[\s,;]+/).map((b) => b.trim().toUpperCase()).filter(Boolean)

/** The reason the server stores: the reason, then the notes (the API has one text field, at most 500 characters). */
const reasonText = (reason: string, notes: string) => [reason.trim(), notes.trim() ? `Notes: ${notes.trim()}` : ''].filter(Boolean).join('\n')

function MedicineSearch({ value, onPick, onClear, invalid, describedBy }: { value: Medicine | null; onPick: (m: Medicine) => void; onClear: () => void; invalid?: boolean; describedBy?: string }) {
  const id = useId()
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<{ q: string; rows: Medicine[]; error: string | null } | null>(null)
  const term = q.trim()
  useEffect(() => {
    if (term.length < 2) return
    let alive = true
    const t = setTimeout(() => {
      listMedicines({ q: term, page: 1, pageSize: 12 }).then(
        (r) => alive && setRows({ q: term, rows: r.rows, error: null }),
        (e) => alive && setRows({ q: term, rows: [], error: errorText(e) }),
      )
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [term])

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-ink-100 bg-ink-25 px-3 py-2">
        <div className="min-w-0">
          <div className="truncate font-medium text-ink-800">{value.name}</div>
          <div className="tnum truncate text-caption text-ink-400">{[value.id, value.pack, value.brand].filter(Boolean).join(' · ')}</div>
        </div>
        <Button variant="ghost" size="sm" onClick={onClear} aria-label={`Change medicine (${value.name})`}><X />Change</Button>
      </div>
    )
  }
  const shown = rows && rows.q === term && term.length >= 2 ? rows : null
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" />
        <Input id="recall-medicine" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the catalogue by name, generic or code" className="pl-9" aria-invalid={invalid || undefined} aria-describedby={describedBy} aria-controls={id} autoComplete="off" />
      </div>
      {term.length >= 2 ? (
        <ul id={id} className="mt-1 max-h-72 overflow-y-auto rounded-lg border border-ink-100 bg-white shadow-sm" aria-label="Matching medicines">
          {!shown ? <li className="px-3 py-2 text-caption text-ink-400">Searching…</li> : null}
          {shown?.error ? <li className="px-3 py-2 text-caption text-critical-700">{shown.error}</li> : null}
          {shown && !shown.error && !shown.rows.length ? <li className="px-3 py-2 text-caption text-ink-400">No medicine matches “{term}”.</li> : null}
          {shown?.rows.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => onPick(m)} className="flex w-full items-start justify-between gap-3 px-3 py-2 text-left hover:bg-brand-50 focus-visible:bg-brand-50 focus-visible:outline-none">
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink-800">{m.name}</span>
                  <span className="block truncate text-caption text-ink-400">{[m.generic, m.pack].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="tnum shrink-0 text-caption text-ink-400">{m.id}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function FieldError({ id, messages }: { id: string; messages?: string[] }) {
  if (!messages?.length) return null
  return <p id={id} className="mt-1 text-caption text-critical-700">{messages[0]}</p>
}

/**
 * Issue a recall (pharmacy.approve): the medicine, the batch numbers (matched at every
 * pharmacy, case-insensitively), reason, severity, notice reference. Issuing can't be
 * undone: the matching batches stop selling at once and their numbers can never be
 * received again. The API has no dry run, so what it reached (pharmacies, batches, packs,
 * orders) is shown right after issuing.
 */
export function RecallFormScreen() {
  const router = useRouter()
  const allowed = can('pharmacy.approve')
  const [medicine, setMedicine] = useState<Medicine | null>(null)
  const [batches, setBatches] = useState<string[]>([])
  const [batchInput, setBatchInput] = useState('')
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [severity, setSeverity] = useState<RecallSeverity | null>(null)
  const [reference, setReference] = useState('')
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState(false)

  const addBatches = (text: string) => {
    const add = splitBatches(text)
    if (!add.length) return
    setBatches((prev) => {
      const next = [...prev]
      for (const b of add) if (!next.includes(b)) next.push(b)
      if (next.length > MAX_BATCHES) toast.error(`At most ${MAX_BATCHES} batch numbers per recall.`)
      return next.slice(0, MAX_BATCHES)
    })
    setBatchInput('')
    setErrors((e) => ({ ...e, batchNumbers: [] }))
  }
  const fullReason = reasonText(reason, notes)

  function validate() {
    const e: Record<string, string[]> = {}
    if (!medicine) e.medicineCode = ['Choose the medicine being recalled.']
    const pending = splitBatches(batchInput)
    if (!batches.length && !pending.length) e.batchNumbers = ['Add at least one batch number.']
    else if (batches.some((b) => b.length > 40) || pending.some((b) => b.length > 40)) e.batchNumbers = ['Batch numbers are at most 40 characters.']
    if (reason.trim().length < 5) e.reason = ['Say why (at least 5 characters), e.g. the manufacturer’s notice.']
    else if (fullReason.length > REASON_MAX) e.reason = [`Reason and notes together are at most ${REASON_MAX} characters (${fullReason.length} now).`]
    if (!severity) e.severity = ['Choose the recall class.']
    if (reference.trim().length > 80) e.reference = ['At most 80 characters.']
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (batchInput.trim()) addBatches(batchInput)
    if (!validate() || !medicine || !severity) return
    const list = [...new Set([...batches, ...splitBatches(batchInput)])].slice(0, MAX_BATCHES)
    confirmAction({
      title: `Recall ${list.length} batch${list.length === 1 ? '' : 'es'} of ${medicine.name}?`,
      description: `${SEVERITY_LABEL[severity]} · ${list.join(', ')}. Every pharmacy holding these batches (partners and the KDC+ Store) stops selling them immediately; open orders’ reservations move to other stock where possible and the rest are flagged for re-pick. These batch numbers can never be received again, even after the recall is closed. This can’t be undone.`,
      confirmLabel: 'Issue recall',
      destructive: true,
      onConfirm: async () => {
        setBusy(true)
        try {
          const r = await issueRecall({ medicineCode: medicine.id, batchNumbers: list, reason: fullReason, severity, reference: reference.trim() || undefined })
          const i = r.issued
          if (i.batches) toast.success(`Recall ${r.code} issued: ${count(i.batches)} batch${i.batches === 1 ? '' : 'es'} at ${count(i.pharmacies)} pharmac${i.pharmacies === 1 ? 'y' : 'ies'}, ${count(i.packs)} packs blocked${i.orders ? `, ${count(i.orders)} order${i.orders === 1 ? '' : 's'} flagged for re-pick` : ''}.`, { duration: 8000 })
          else toast.warning(`Recall ${r.code} issued. No pharmacy holds these batches now; they can’t be received from here on.`, { duration: 8000 })
          router.push(recallHref(r.code))
        } catch (e) {
          if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields)
          toast.error(errorText(e))
          setBusy(false)
          throw e
        }
      },
    })
  }

  if (!allowed) {
    return (
      <>
        <PageHeader title="Issue recall" />
        <Panel><p className="text-body-sm text-ink-600">Issuing a recall needs the <span className="font-medium">pharmacy.approve</span> permission.</p></Panel>
      </>
    )
  }
  return (
    <>
      <Link href={RECALLS_ROOT} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        Recalls
      </Link>
      <PageHeader title="Issue recall" description="Withdraw batches of a medicine from every pharmacy on KDC+ at once." />
      <form onSubmit={submit} noValidate className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Panel title="What is recalled">
            <div className="space-y-4">
              <div>
                <Label htmlFor="recall-medicine">Medicine</Label>
                <div className="mt-1.5">
                  <MedicineSearch value={medicine} onPick={(m) => { setMedicine(m); setErrors((e) => ({ ...e, medicineCode: [] })) }} onClear={() => setMedicine(null)} invalid={Boolean(errors.medicineCode?.length)} describedBy="err-medicine" />
                </div>
                <FieldError id="err-medicine" messages={errors.medicineCode} />
              </div>
              <div>
                <Label htmlFor="recall-batch">Batch numbers</Label>
                <p className="text-caption text-ink-400">Type and press Enter, or paste several separated by commas, spaces or new lines. Matched case-insensitively at every pharmacy (up to {MAX_BATCHES}).</p>
                <div className={cn('mt-1.5 flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border bg-white px-2 py-1.5 focus-within:ring-2 focus-within:ring-brand-200', errors.batchNumbers?.length ? 'border-critical-400' : 'border-ink-100')}>
                  {batches.map((b) => (
                    <span key={b} className="tnum inline-flex items-center gap-1 rounded bg-critical-50 py-0.5 pr-1 pl-2 text-caption font-semibold text-critical-800">
                      {b}
                      <button type="button" onClick={() => setBatches((prev) => prev.filter((x) => x !== b))} className="rounded p-0.5 hover:bg-critical-100" aria-label={`Remove batch ${b}`}><X className="size-3" /></button>
                    </span>
                  ))}
                  <input
                    id="recall-batch"
                    value={batchInput}
                    onChange={(e) => (/[,;\s]/.test(e.target.value) ? addBatches(e.target.value) : setBatchInput(e.target.value))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); addBatches(batchInput) }
                      else if (e.key === 'Backspace' && !batchInput && batches.length) setBatches((prev) => prev.slice(0, -1))
                    }}
                    onBlur={() => batchInput.trim() && addBatches(batchInput)}
                    onPaste={(e) => { e.preventDefault(); addBatches(batchInput + e.clipboardData.getData('text')) }}
                    placeholder={batches.length ? 'Add another' : 'e.g. DL2405A'}
                    className="tnum min-w-[120px] flex-1 bg-transparent px-1 py-1 text-body-sm uppercase outline-none placeholder:normal-case placeholder:text-ink-300"
                    aria-invalid={Boolean(errors.batchNumbers?.length) || undefined}
                    aria-describedby="err-batches"
                    maxLength={400}
                    autoComplete="off"
                  />
                </div>
                <FieldError id="err-batches" messages={errors.batchNumbers} />
              </div>
            </div>
          </Panel>
          <Panel title="Why">
            <div className="space-y-4">
              <fieldset>
                <legend className="text-body-sm font-medium text-ink-700">Severity</legend>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-describedby="err-severity">
                  {SEVERITIES.map((s) => (
                    <label key={s} className={cn('cursor-pointer rounded-lg border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-200', severity === s ? (s === 'class_i' ? 'border-critical-400 bg-critical-50' : s === 'class_ii' ? 'border-caution-400 bg-caution-50' : 'border-brand-300 bg-brand-50') : 'border-ink-100 hover:bg-ink-25')}>
                      <input type="radio" name="severity" value={s} checked={severity === s} onChange={() => { setSeverity(s); setErrors((e) => ({ ...e, severity: [] })) }} className="sr-only" />
                      <span className="block font-semibold text-ink-800">{SEVERITY_LABEL[s]}</span>
                      <span className="block text-caption text-ink-500">{SEVERITY_HINT[s]}</span>
                    </label>
                  ))}
                </div>
                <FieldError id="err-severity" messages={errors.severity} />
              </fieldset>
              <div>
                <Label htmlFor="recall-reason">Reason</Label>
                <Textarea id="recall-reason" value={reason} onChange={(e) => { setReason(e.target.value); setErrors((x) => ({ ...x, reason: [] })) }} rows={3} className="mt-1.5" placeholder="e.g. Manufacturer recall: dissolution failure in stability testing" aria-invalid={Boolean(errors.reason?.length) || undefined} aria-describedby="err-reason" />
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
                <Label htmlFor="recall-notes">Notes for pharmacies <span className="font-normal text-ink-400">(optional)</span></Label>
                <Textarea id="recall-notes" value={notes} onChange={(e) => { setNotes(e.target.value); setErrors((x) => ({ ...x, reason: [] })) }} rows={2} className="mt-1.5" placeholder="e.g. Keep the stock aside; return to the supplier with a debit note" />
                <p className={cn('mt-1 text-right text-caption tnum', fullReason.length > REASON_MAX ? 'text-critical-700' : 'text-ink-400')}>{fullReason.length} / {REASON_MAX} (sent with the reason)</p>
              </div>
            </div>
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Before you issue">
            <ul className="space-y-2 text-body-sm text-ink-600">
              <li className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-critical-600" /><span>Matching batches at <b className="font-medium text-ink-800">every pharmacy</b> become <i>recalled</i> at once: never sold, reserved, packed or delivered.</span></li>
              <li className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-caution-600" /><span>Open orders on those batches move to other stock where it exists; the rest are flagged <i>short</i> and must be re-picked. Orders out for delivery are only flagged.</span></li>
              <li className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-ink-400" /><span>Partner pharmacies are notified by email and in their portal, and must acknowledge. Closing the recall later keeps the batches recalled.</span></li>
            </ul>
            {medicine && batches.length ? (
              <div className="mt-4 rounded-lg bg-ink-25 p-3 text-body-sm">
                <div className="font-medium text-ink-800">{medicine.name}</div>
                <div className="text-caption text-ink-500">{batches.length} batch{batches.length === 1 ? '' : 'es'}{severity ? ` · ${SEVERITY_LABEL[severity]}` : ''}</div>
                <p className="mt-2 text-caption text-ink-400">Pharmacies, packs and orders affected are shown as soon as it is issued.</p>
              </div>
            ) : null}
          </Panel>
          <div className="flex gap-2 xl:flex-col">
            <Button type="submit" variant="destructive" disabled={busy} className="flex-1 xl:flex-none">{busy ? 'Issuing…' : 'Review and issue'}</Button>
            <Button type="button" variant="secondary" asChild className="flex-1 xl:flex-none"><Link href={RECALLS_ROOT}>Cancel</Link></Button>
          </div>
        </div>
      </form>
    </>
  )
}
