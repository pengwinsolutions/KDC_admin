'use client'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Banknote, CheckCircle2, Download, ImageOff, PackageCheck, XCircle } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { count, dateTime, humanize } from '@/lib/format'
import { act } from '@/lib/task'
import { approveReturn, closeReturnNotReceived, creditNotePdf, getReturn, moneyHistory, refundReturn, rejectReturn, returnPhoto, type CreditNote, type MoneyEvent, type PharmacyReturn } from '@/services/pharmacy-money.service'
import { can } from '@/store/session.store'
import { confirmAction, openForm } from '@/store/overlay.store'
import { NeedsServer } from '../inventory/shared'
import { partnerHref } from '../pharmacy/PartnerSheet'
import { paise, useDownload } from '../pharmacy-finance/ui'
import { ReceiveDialog } from './ReceiveDialog'
import { RETURNS_ROOT } from './ReturnsScreen'
import { NEXT_STEP, PAYMENT_LABEL, ReturnStatusBadge } from './ui'

const STEPS = ['requested', 'approved', 'received', 'refunded'] as const

const actor = (e: MoneyEvent) => e.actorName ?? e.actorEmail ?? (e.actorType === 'system' ? 'KDC+ (automatic)' : humanize(e.actorType))

/** One return: lines, evidence, credit note, refund and the actions for its status. `/pharmacy/returns/:code`. */
export function ReturnDetailScreen({ code }: { code: string }) {
  const fetcher = useCallback(() => getReturn(code), [code])
  const res = useResource(fetcher, code)
  const [updated, setUpdated] = useState<PharmacyReturn | null>(null)
  const [tick, setTick] = useState(0)
  const [receiving, setReceiving] = useState(false)
  const fetchHistory = useCallback(() => (can('audit_logs.view') ? moneyHistory('pharmacy_return', code) : Promise.resolve([] as MoneyEvent[])), [code])
  const history = useResource(fetchHistory, `${code}:${tick}`, { keepOnError: true })
  const dl = useDownload()

  if (!LIVE) return <NeedsServer what="Pharmacy returns" />
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  const r = updated && updated.code === res.data?.code ? updated : res.data
  if (!r) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  const done = (next: PharmacyReturn) => {
    setUpdated(next)
    setTick((n) => n + 1)
  }
  const approver = can('pharmacy.approve')
  const editor = can('pharmacy.edit')
  const cod = r.paymentMethod === 'cod'
  const cnTotal = r.creditNote?.totalPaise ?? 0

  const approve = () =>
    openForm<{ note: string }>({
      title: `Approve ${r.code}?`,
      description: 'The patient is told to hand the packs back; the pharmacy records them when they arrive.',
      fields: [{ name: 'note', label: 'Note for the patient', type: 'textarea', full: true, placeholder: 'Optional', validate: (v) => (v && String(v).trim().length < 3 ? 'At least 3 characters.' : undefined) }],
      submitLabel: 'Approve',
      onSubmit: async (v) => done(await act(() => approveReturn(r.code, v.note || undefined), 'Return approved')),
    })
  const reject = () => confirmAction({ title: `Reject ${r.code}?`, description: 'The patient sees your reason.', destructive: true, confirmLabel: 'Reject return', reason: { label: 'Reason (shown to the patient)', placeholder: 'e.g. Seal intact and within shelf life; not a defect' }, onConfirm: async (note) => done(await act(() => rejectReturn(r.code, note.trim()), 'Return rejected')) })
  const notReceived = () => confirmAction({ title: `Close ${r.code} as not received?`, description: 'For packs that never came back: nothing is restocked or refunded, and the patient is told.', destructive: true, confirmLabel: 'Close return', reason: { label: 'What happened (shown to the patient)', placeholder: 'e.g. The patient didn’t hand the packs back within 14 days' }, onConfirm: async (note) => done(await act(() => closeReturnNotReceived(r.code, note.trim()), 'Return closed')) })
  const refund = () =>
    cod
      ? openForm<{ reference: string; paidBy: string }>({
          title: `Cash refund ${paise(cnTotal)}`,
          description: 'Cash on delivery: the cash is handed back in person. Who paid it decides the settlement: a refund the pharmacy paid reduces the cash it holds.',
          fields: [
            { name: 'reference', label: 'Receipt / voucher reference', required: true, placeholder: 'e.g. TEST-CASH-0001', validate: (v) => (String(v).trim().length < 2 ? 'At least 2 characters.' : undefined) },
            { name: 'paidBy', label: 'Paid by', type: 'select', required: true, options: [{ value: 'kdc', label: 'KDC+ (support / agent)' }, { value: 'pharmacy', label: 'The pharmacy' }] },
          ],
          initial: { paidBy: 'kdc' },
          submitLabel: 'Record refund',
          onSubmit: async (v) => done(await act(() => refundReturn(r.code, { reference: v.reference, paidBy: v.paidBy as 'kdc' | 'pharmacy' }), 'Cash refund recorded')),
        })
      : confirmAction({ title: `Refund ${paise(cnTotal)}?`, description: `Credit note ${r.creditNote?.number ?? ''}: refunded to the patient’s original online payment (Cashfree).`, confirmLabel: 'Refund', onConfirm: async () => done(await act(() => refundReturn(r.code), 'Refund queued')) })

  const stepIndex = STEPS.indexOf(r.status as (typeof STEPS)[number])
  const off = r.status === 'rejected' || r.status === 'cancelled'

  return (
    <>
      <Link href={RETURNS_ROOT} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        Pharmacy returns
      </Link>
      <PageHeader
        title={r.code}
        description={`${r.reasonLabel} · order ${r.orderCode} · ${r.pharmacy.name}`}
        actions={
          <>
            <ReturnStatusBadge status={r.status} />
            {r.creditNote ? <Button variant="secondary" onClick={() => void dl.run('cn', () => creditNotePdf(r.code), `${r.creditNote!.number.replace(/\//g, '-')}.pdf`)} disabled={dl.busy === 'cn'}><Download />{dl.busy === 'cn' ? 'Downloading…' : 'Credit note PDF'}</Button> : null}
            {r.status === 'requested' && approver ? <Button variant="destructive-soft" onClick={reject}><XCircle />Reject</Button> : null}
            {r.status === 'requested' && approver ? <Button onClick={approve}><CheckCircle2 />Approve</Button> : null}
            {r.status === 'approved' && approver ? <Button variant="destructive-soft" onClick={notReceived}><XCircle />Not received</Button> : null}
            {r.status === 'approved' && editor ? <Button variant="success" onClick={() => setReceiving(true)}><PackageCheck />Receive</Button> : null}
            {r.status === 'received' && approver ? <Button onClick={refund}><Banknote />{cod ? 'Record cash refund' : 'Refund'}</Button> : null}
          </>
        }
      />

      {/* Progress through the return's life. */}
      <ol className="mb-4 grid grid-cols-4 gap-2 rounded-card bg-white px-5 py-4 shadow-tile" aria-label="Progress">
        {STEPS.map((s, i) => {
          const reached = !off && i <= stepIndex
          return (
            <li key={s} className="min-w-0">
              <div className={`h-1.5 rounded-full ${reached ? 'bg-brand-600' : 'bg-ink-50'}`} aria-hidden />
              <div className={`mt-1.5 truncate text-caption font-medium ${reached ? 'text-ink-800' : 'text-ink-400'}`}>{humanize(s)}</div>
            </li>
          )
        })}
      </ol>
      {off ? <p className="mb-4 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600" role="status">{r.status === 'rejected' ? `Rejected${r.decision?.note ? `: ${r.decision.note}` : ''}` : 'Cancelled by the patient.'}</p> : NEXT_STEP[r.status] ? <p className="mb-4 text-caption text-ink-500">Next: {NEXT_STEP[r.status]}{r.status === 'received' && !approver ? ' (needs pharmacy.approve)' : ''}.</p> : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <Panel title={`Lines (${count(r.lines.length)})`} description="Split by the batch the packs left from." flush>
            <SimpleTable
              rows={r.lines}
              rowKey={(l) => String(l.id)}
              caption={`Lines of ${r.code}`}
              columns={[
                { key: 'name', header: 'Medicine', cell: (l) => <div><div className="font-medium text-ink-800">{l.name}</div>{l.note ? <div className="text-caption text-ink-500">{l.note}</div> : null}</div> },
                { key: 'batch', header: 'Batch', cell: (l) => <span className="tnum">{l.batchNo ?? '—'}</span> },
                { key: 'qty', header: 'Requested', align: 'right', cell: (l) => <span className="tnum">{count(l.qty)}</span> },
                { key: 'recv', header: 'Received', align: 'right', cell: (l) => <span className="tnum">{l.receivedQty === null ? '—' : count(l.receivedQty)}</span> },
                { key: 'disp', header: 'Outcome', hideBelow: 'sm', cell: (l) => (l.disposition ? <StatusBadge label={l.disposition === 'restock' ? 'Restocked' : 'Written off'} tone={l.disposition === 'restock' ? 'success' : 'neutral'} /> : <span className="text-ink-300">—</span>) },
              ]}
            />
          </Panel>
          {r.note ? <Panel title={r.source === 'admin' ? 'Note (KDC+ support)' : 'Patient’s note'}><p className="text-body-sm whitespace-pre-line text-ink-700">{r.note}</p></Panel> : null}
          <Panel title={`Photos (${r.photoFileIds.length})`}>
            {r.photoFileIds.length ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {r.photoFileIds.map((id) => <Photo key={id} code={r.code} fileId={id} />)}
              </div>
            ) : (
              <p className="text-body-sm text-ink-500">No photos were sent with this return.</p>
            )}
          </Panel>
          {r.creditNote ? <CreditNotePanel cn={r.creditNote} /> : null}
        </div>
        <div className="min-w-0 space-y-4">
          <Panel title="Patient and order">
            <KV
              className="sm:grid-cols-1"
              items={[
                ['Patient', r.patient ? (r.patient.userId && can('patients.view') ? <Link key="p" href={`/patients/${r.patient.userId}`} className="text-brand-700 hover:underline">{r.patient.name}</Link> : r.patient.name) : '—'],
                ['Order', <Link key="o" href={`/pharmacy?order=${encodeURIComponent(r.orderCode)}`} className="tnum text-brand-700 hover:underline">{r.orderCode}</Link>],
                ['Pharmacy', <Link key="ph" href={partnerHref(r.pharmacy.code)} className="text-brand-700 hover:underline">{r.pharmacy.name}</Link>],
                ['Payment', PAYMENT_LABEL[r.paymentMethod] ?? r.paymentMethod],
                ['Requested', `${dateTime(r.createdAt)}${r.source === 'admin' ? ' · by KDC+ support' : ' · by the patient'}`],
                ...(r.decision ? ([[r.status === 'rejected' ? 'Rejected' : 'Decided', `${dateTime(r.decision.at)}${r.decision.note ? ` · ${r.decision.note}` : ''}`]] as [string, string][]) : []),
                ...(r.receivedAt ? ([['Received', dateTime(r.receivedAt)]] as [string, string][]) : []),
              ]}
            />
          </Panel>
          {r.refund ? (
            <Panel title="Refund">
              <KV
                items={[
                  ['Amount', <span key="a" className="font-semibold">{paise(r.refund.amountPaise)}</span>],
                  ['Method', r.refund.method === 'cash' ? 'Cash' : 'Original payment'],
                  ...(r.refund.method === 'cash' ? ([['Paid by', r.refund.paidBy === 'pharmacy' ? 'The pharmacy' : 'KDC+'], ['Reference', r.refund.reference ?? '—']] as [string, string][]) : []),
                  ['When', dateTime(r.refund.at)],
                ]}
              />
            </Panel>
          ) : null}
          {history.data?.length ? (
            <Panel title="History">
              <ol className="relative space-y-3 border-l border-ink-100 pl-4">
                {history.data.map((e) => (
                  <li key={e.id} className="relative">
                    <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-brand-500 ring-2 ring-white" aria-hidden />
                    <div className="text-body-sm font-medium text-ink-800">{humanize(e.action.split('.').pop() ?? e.action)}</div>
                    <div className="text-caption text-ink-400">{dateTime(e.createdAt)} · {actor(e)}</div>
                  </li>
                ))}
              </ol>
            </Panel>
          ) : null}
        </div>
      </div>
      <ReceiveDialog ret={r} open={receiving} onOpenChange={setReceiving} onDone={done} />
    </>
  )
}

function CreditNotePanel({ cn }: { cn: CreditNote }) {
  const tax = cn.taxPaise ?? (cn.cgstPaise ?? 0) + (cn.sgstPaise ?? 0) + (cn.igstPaise ?? 0)
  return (
    <Panel title={`Credit note ${cn.number}`} description={[cn.invoiceNumber ? `Against invoice ${cn.invoiceNumber}` : null, cn.placeOfSupply ? `${cn.placeOfSupply} (${cn.supply === 'inter' ? 'IGST' : 'CGST + SGST'})` : null, dateTime(cn.issuedAt)].filter(Boolean).join(' · ')} flush>
      {cn.lines?.length ? (
        <SimpleTable
          rows={cn.lines}
          rowKey={(l) => `${l.orderItemId}:${l.batchNo}`}
          caption={`Lines of ${cn.number}`}
          columns={[
            { key: 'name', header: 'Item', cell: (l) => <div><div className="text-ink-800">{l.name}</div><div className="tnum text-caption text-ink-400">{[l.hsnCode ? `HSN ${l.hsnCode}` : null, l.batchNo].filter(Boolean).join(' · ')}</div></div> },
            { key: 'qty', header: 'Qty', align: 'right', cell: (l) => <span className="tnum">{l.qty}</span> },
            { key: 'rate', header: 'GST', align: 'right', hideBelow: 'sm', cell: (l) => <span className="tnum">{l.gstRate}%</span> },
            { key: 'taxable', header: 'Taxable', align: 'right', cell: (l) => <span className="tnum">{paise(l.taxablePaise)}</span> },
            { key: 'total', header: 'Total', align: 'right', cell: (l) => <span className="tnum font-medium">{paise(l.totalPaise)}</span> },
          ]}
        />
      ) : null}
      <dl className="tnum flex flex-wrap justify-end gap-x-8 gap-y-2 border-t border-ink-50 px-5 py-3 text-body-sm">
        <div><dt className="text-caption text-ink-400">Taxable</dt><dd className="font-medium text-ink-800">{paise(cn.taxablePaise)}</dd></div>
        {cn.supply === 'inter' ? <div><dt className="text-caption text-ink-400">IGST</dt><dd className="font-medium text-ink-800">{paise(cn.igstPaise)}</dd></div> : <><div><dt className="text-caption text-ink-400">CGST</dt><dd className="font-medium text-ink-800">{paise(cn.cgstPaise)}</dd></div><div><dt className="text-caption text-ink-400">SGST</dt><dd className="font-medium text-ink-800">{paise(cn.sgstPaise)}</dd></div></>}
        <div><dt className="text-caption text-ink-400">Tax</dt><dd className="font-medium text-ink-800">{paise(tax)}</dd></div>
        <div><dt className="text-caption text-ink-400">Credit total</dt><dd className="font-display text-title-sm text-ink-900">{paise(cn.totalPaise)}</dd></div>
      </dl>
      {cn.amountInWords ? <p className="px-5 pb-4 text-caption text-ink-500">{cn.amountInWords}</p> : null}
    </Panel>
  )
}

/** An evidence photo, fetched with the session (the content route needs the bearer token). */
function Photo({ code, fileId }: { code: string; fileId: number }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    let made: string | null = null
    returnPhoto(code, fileId).then(
      (f) => {
        made = URL.createObjectURL(f.blob)
        if (alive) setUrl(made)
      },
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [code, fileId])
  if (failed) return <div className="grid aspect-square place-items-center rounded-chip bg-ink-50 text-ink-300"><ImageOff className="size-6" aria-label="Photo unavailable" /></div>
  if (!url) return <Skeleton className="aspect-square w-full rounded-chip" />
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-chip ring-1 ring-ink-100 hover:ring-brand-300">
      {/* eslint-disable-next-line @next/next/no-img-element -- a blob URL from an authenticated download */}
      <img src={url} alt={`Return evidence ${fileId}`} className="aspect-square w-full object-cover" />
    </a>
  )
}
