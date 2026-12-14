'use client'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { ArrowLeft, Banknote, Check, CheckCircle2, Download, ExternalLink, PackageCheck, Printer, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState, KV, PageHeader, Panel, SectionTitle, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { approveReturn, closeReturnNotReceived, CUSTOMER_RETURN_LABEL, CUSTOMER_RETURN_TONE, downloadCreditNote, getReturn, openCreditNote, paise, rejectReturn, returnPhoto, type CustomerReturn } from '@/services/portal/returns'
import { openForm } from '@/store/overlay.store'
import { ProofPhoto } from '../order-wave2'
import { MoneyRow, NoAccess, useCan } from '../wave5-ui'
import { ReceiveDialog, RefundDialog, RejectDialog } from './return-dialogs'

const STEPS = [
  { key: 'requested', label: 'Requested' },
  { key: 'approved', label: 'Approved' },
  { key: 'received', label: 'Received' },
  { key: 'refunded', label: 'Refunded' },
] as const

/** Requested → Approved → Received → Refunded, with the time of each step reached; rejected / withdrawn stop after the first. */
function ReturnSteps({ r }: { r: CustomerReturn }) {
  const stopped = r.status === 'rejected' || r.status === 'cancelled'
  const reached = stopped ? 0 : STEPS.findIndex((s) => s.key === r.status)
  const at: Record<string, string | null> = { requested: r.createdAt, approved: stopped ? null : (r.decision?.at ?? null), received: r.receivedAt, refunded: r.refund?.at ?? null }
  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Return progress">
      {STEPS.map((s, i) => {
        const done = i <= reached
        const current = i === reached && !stopped
        return (
          <li key={s.key} className="flex items-start gap-2.5">
            <span className={cn('mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-micro font-semibold', done ? (current && r.status !== 'refunded' ? 'bg-brand-600 text-white' : 'bg-vital-600 text-white') : 'bg-ink-50 text-ink-400 ring-1 ring-ink-100')}>
              {done && !(current && r.status !== 'refunded') ? <Check className="size-3.5" aria-hidden /> : i + 1}
            </span>
            <div className="min-w-0">
              <div className={cn('text-body-sm font-medium', done ? 'text-ink-800' : 'text-ink-400')}>{s.label}</div>
              <div className="tnum text-caption text-ink-400">{done && at[s.key] ? dateTime(at[s.key]) : '—'}</div>
            </div>
          </li>
        )
      })}
      {stopped ? (
        <li className="col-span-2 flex items-center gap-2 text-body-sm text-critical-700 sm:col-span-4">
          <XCircle className="size-4" aria-hidden />
          {r.status === 'rejected' ? `Rejected ${dateTime(r.decision?.at)}` : 'Withdrawn by the patient'}
        </li>
      ) : null}
    </ol>
  )
}

/** What to do next, in one line, by status and permission. */
function NextStep({ r, can }: { r: CustomerReturn; can: (s: string) => boolean }) {
  const text =
    r.status === 'requested'
      ? can('returns.approve')
        ? 'Check the reason and photos, then approve the return (the patient sends the packs back) or reject it with a reason.'
        : 'Waiting for someone with return approval to review it.'
      : r.status === 'approved'
        ? can('returns.edit')
          ? 'When the packs are back at the store, receive them: restock what can be sold, write off the rest. A credit note is issued.'
          : 'Waiting for the packs to come back to the store.'
        : r.status === 'received'
          ? can('returns.approve')
            ? r.paymentMethod === 'cod'
              ? 'Hand the cash back to the patient and record the refund with its voucher reference.'
              : 'Refund the credit note to the patient’s online payment.'
            : 'Waiting for someone with return approval to refund it.'
          : null
  if (!text) return null
  return <p className="mb-4 rounded-chip bg-brand-50 px-3 py-2 text-caption text-brand-700" role="status">{text}</p>
}

export function PharmacyReturnDetailScreen({ code }: { code: string }) {
  const { ready, can } = useCan()
  const fetchReturn = useCallback(() => getReturn(code), [code])
  const res = useResource(fetchReturn, code)
  const [updated, setUpdated] = useState<CustomerReturn | null>(null)
  const r = updated && updated.code === res.data?.code ? updated : res.data
  const [dialog, setDialog] = useState<'receive' | 'refund' | 'reject' | null>(null)
  const loadPhoto = useCallback((id: number) => () => returnPhoto(code, id), [code])

  if (ready && !can('returns.view')) return <><PageHeader title="Return" /><NoAccess what="customer returns" /></>
  if (res.error) return <ErrorState message={res.errorStatus === 404 ? 'This return wasn’t found, or it belongs to another store.' : res.error} onRetry={res.reload} />
  if (!r) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  const approve = () =>
    openForm<{ note: string }>({
      title: `Approve ${r.code}?`,
      description: 'The patient is told to send the packs back. You record what arrives when it is here.',
      fields: [{ name: 'note', label: 'Note for the patient (optional)', type: 'textarea', full: true, placeholder: 'e.g. Please keep the strip in its box.', validate: (v) => { const t = String(v ?? '').trim(); return t && (t.length < 3 || t.length > 255) ? '3 to 255 characters.' : undefined } }],
      submitLabel: 'Approve return',
      onSubmit: async ({ note }) => setUpdated(await act(() => approveReturn(r.code, note || undefined), 'Return approved')),
    })
  const notReceived = () =>
    openForm<{ note: string }>({
      title: `Close ${r.code} as not received?`,
      description: 'For packs that never came back: nothing is restocked or refunded, and the patient is told.',
      fields: [{ name: 'note', label: 'What happened (shown to the patient)', type: 'textarea', required: true, full: true, placeholder: 'e.g. The patient didn’t hand the packs back within 14 days', validate: (v) => { const t = String(v ?? '').trim(); return t.length < 3 || t.length > 255 ? '3 to 255 characters.' : undefined } }],
      submitLabel: 'Close return',
      onSubmit: async ({ note }) => setUpdated(await act(() => closeReturnNotReceived(r.code, note.trim()), 'Return closed')),
    })
  const pdf = (fn: () => Promise<void>) => fn().catch((e) => toast.error(errorText(e)))
  const cn_ = r.creditNote
  const packs = r.lines.reduce((t, l) => t + l.qty, 0)
  const received = r.lines.reduce((t, l) => t + (l.receivedQty ?? 0), 0)

  return (
    <>
      <Link href="/pharmacy-portal/returns" className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        All returns
      </Link>
      <PageHeader
        title={r.code}
        description={`${r.reasonLabel} · ${packs} pack${packs === 1 ? '' : 's'} · requested ${dateTime(r.createdAt)}`}
        actions={
          <>
            <StatusBadge label={CUSTOMER_RETURN_LABEL[r.status]} tone={CUSTOMER_RETURN_TONE[r.status]} />
            {r.status === 'requested' && can('returns.approve') ? <Button variant="destructive-soft" onClick={() => setDialog('reject')}><XCircle />Reject</Button> : null}
            {r.status === 'requested' && can('returns.approve') ? <Button onClick={approve}><CheckCircle2 />Approve</Button> : null}
            {r.status === 'approved' && can('returns.approve') ? <Button variant="destructive-soft" onClick={notReceived}><XCircle />Not received</Button> : null}
            {r.status === 'approved' && can('returns.edit') ? <Button onClick={() => setDialog('receive')}><PackageCheck />Receive packs</Button> : null}
            {r.status === 'received' && can('returns.approve') && cn_ ? <Button variant="success" onClick={() => setDialog('refund')}><Banknote />Refund {paise(cn_.totalPaise)}</Button> : null}
            {cn_ && can('billing.view') ? <Button variant="secondary" onClick={() => void pdf(() => downloadCreditNote(r.code, cn_.number))}><Download />Credit note PDF</Button> : null}
          </>
        }
      />
      <NextStep r={r} can={can} />
      <Panel className="mb-4">
        <ReturnSteps r={r} />
      </Panel>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Panel title="Request">
            <KV
              items={[
                ['Order', <Link key="o" href={`/pharmacy-portal/orders/${encodeURIComponent(r.orderCode)}`} className="tnum font-medium text-brand-700 hover:underline">{r.orderCode}</Link>],
                ['Patient', r.patient ? `${r.patient.name} (${r.patient.code})` : '—'],
                ['Reason', r.reasonLabel],
                ['Patient’s note', r.note || '—'],
                ['Payment', r.paymentMethod === 'cod' ? 'Cash on delivery' : 'Online'],
                ['Opened by', r.source === 'admin' ? 'KDC+ support, for the patient' : 'The patient'],
                ...(r.decision ? ([[r.status === 'rejected' ? 'Rejected' : 'Decision', `${dateTime(r.decision.at)}${r.decision.note ? ` · ${r.decision.note}` : ''}`]] as [string, string][]) : []),
              ]}
            />
            <SectionTitle className="mt-5">Packs</SectionTitle>
            <div className="overflow-x-auto">
              <table className="w-full text-body-sm">
                <thead>
                  <tr className="border-b border-ink-50 text-left text-caption text-ink-400">
                    <th scope="col" className="py-2 pr-3 font-medium">Medicine</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Batch</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Asked</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Received</th>
                    <th scope="col" className="py-2 font-medium">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {r.lines.map((l) => (
                    <tr key={l.id} className="border-b border-ink-50 last:border-0">
                      <td className="py-2 pr-3 text-ink-800">{l.name}</td>
                      <td className="tnum py-2 pr-3 text-ink-500">{l.batchNo ?? '—'}</td>
                      <td className="tnum py-2 pr-3 text-right">{l.qty}</td>
                      <td className="tnum py-2 pr-3 text-right">{l.receivedQty ?? '—'}</td>
                      <td className="py-2">{l.disposition ? <StatusBadge label={l.disposition === 'restock' ? 'Restocked' : 'Written off'} tone={l.disposition === 'restock' ? 'info' : 'neutral'} /> : <span className="text-ink-300">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {r.receivedAt ? <p className="mt-2 text-caption text-ink-400">Received {dateTime(r.receivedAt)} · {received} of {packs} packs accepted.</p> : null}
          </Panel>
          <Panel title="Photos" description={r.photoFileIds.length ? 'From the patient, as evidence.' : undefined}>
            {r.photoFileIds.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {r.photoFileIds.map((id, i) => <ProofPhoto key={id} load={loadPhoto(id)} label={`Return photo ${i + 1}`} />)}
              </div>
            ) : (
              <p className="text-body-sm text-ink-500">No photos were attached.</p>
            )}
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel
            title="Credit note"
            description={cn_ ? `${cn_.number} · against invoice ${cn_.invoiceNumber ?? '—'}` : 'Issued when the packs are received.'}
            actions={cn_ && can('billing.view') ? <Button variant="ghost" size="sm" onClick={() => void pdf(() => openCreditNote(r.code))}><Printer />Print</Button> : undefined}
          >
            {cn_ ? (
              <>
                <dl>
                  <MoneyRow label="Taxable value" value={paise(cn_.taxablePaise)} />
                  {cn_.supply === 'inter' ? <MoneyRow label="IGST" value={paise(cn_.igstPaise)} /> : (
                    <>
                      <MoneyRow label="CGST" value={paise(cn_.cgstPaise)} />
                      <MoneyRow label="SGST" value={paise(cn_.sgstPaise)} />
                    </>
                  )}
                  <MoneyRow label="Credit note total" value={paise(cn_.totalPaise)} hint={cn_.amountInWords} strong />
                </dl>
                {cn_.lines?.length ? (
                  <>
                    <SectionTitle className="mt-5">By line</SectionTitle>
                    <ul className="divide-y divide-ink-50 text-body-sm">
                      {cn_.lines.map((l, i) => (
                        <li key={i} className="flex items-baseline justify-between gap-3 py-2">
                          <span className="min-w-0">
                            <span className="text-ink-800">{l.qty} × {l.name}</span>
                            <span className="tnum block text-caption text-ink-400">HSN {l.hsnCode ?? '—'} · GST {l.gstRate}%{l.batchNo ? ` · ${l.batchNo}` : ''}</span>
                          </span>
                          <span className="tnum shrink-0 text-ink-800">{paise(l.totalPaise)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <p className="mt-3 text-caption text-ink-400">The delivery fee is never credited on a return.</p>
              </>
            ) : (
              <p className="text-body-sm text-ink-500">Nothing credited yet.</p>
            )}
          </Panel>
          <Panel title="Refund">
            {r.refund ? (
              <KV
                items={[
                  ['Amount', paise(r.refund.amountPaise)],
                  ['Method', r.refund.method === 'cash' ? 'Cash, handed back' : 'Online, through the payment gateway'],
                  ...(r.refund.method === 'cash' ? ([['Paid by', r.refund.paidBy === 'pharmacy' ? 'Your store' : 'KDC+'], ['Reference', r.refund.reference ?? '—']] as [string, string][]) : []),
                  ['When', dateTime(r.refund.at)],
                ]}
              />
            ) : (
              <p className="text-body-sm text-ink-500">{r.status === 'received' ? 'Ready to refund.' : r.status === 'rejected' || r.status === 'cancelled' ? 'No refund for this return.' : 'Refunded after the packs are received.'}</p>
            )}
            {r.status === 'refunded' && r.paymentMethod === 'online' ? (
              <p className="mt-3 flex items-center gap-1.5 text-caption text-ink-400"><ExternalLink className="size-3.5" aria-hidden />Online refunds reduce your next settlement.</p>
            ) : null}
          </Panel>
        </div>
      </div>
      {dialog === 'receive' ? <ReceiveDialog ret={r} open onOpenChange={(o) => !o && setDialog(null)} done={setUpdated} /> : null}
      {dialog === 'refund' ? <RefundDialog ret={r} open onOpenChange={(o) => !o && setDialog(null)} done={setUpdated} /> : null}
      {dialog === 'reject' ? <RejectDialog ret={r} open onOpenChange={(o) => !o && setDialog(null)} onReject={async (note) => setUpdated(await act(() => rejectReturn(r.code, note), 'Return rejected'))} /> : null}
    </>
  )
}
