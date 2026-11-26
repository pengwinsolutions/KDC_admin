'use client'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { ArrowLeft, Ban, BadgeCheck, Download, Pencil, ShieldAlert, Truck, XCircle } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { count, date, dateTime } from '@/lib/format'
import { RETURN_REASON_LABEL, RETURN_STATUS_LABEL, RETURN_TONE, type SupplierReturn } from '@/services/portal/stock-control'
import { ExpiryChip } from '../../inventory/shared'
import { useInFlight } from '../../kdc-store/in-flight'
import { rupee2 } from '../../kdc-store/ui'
import { useStoreCaps, useStoreScope } from '../store-scope'
import { returnAbilities, returnActions, returnKey } from './return-actions'

const STEPS = ['draft', 'dispatched', 'credited'] as const

/** One supplier return: its lines (batch by batch), the debit note, and the credit for it. */
export function SupplierReturnScreen({ code }: { code: string }) {
  const { href, stock } = useStoreScope()
  const caps = useStoreCaps()
  const fetchReturn = useCallback(() => stock.getSupplierReturn(code), [code, stock])
  const res = useResource(fetchReturn, code)
  const [updated, setUpdated] = useState<SupplierReturn | null>(null)
  const r = updated && updated.code === res.data?.code ? updated : res.data
  const actions = returnActions(stock, setUpdated)
  const downloading = useInFlight(returnKey('pdf', code))

  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!r) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }
  const can = returnAbilities(r, caps)
  const money = caps.poMoney && r.totals
  const short = r.lines.filter((l) => l.available !== null && l.qty > l.available)
  const ended = r.status === 'closed' ? r.closeReason : r.status === 'cancelled' ? r.cancelReason : null
  const step = STEPS.indexOf(r.status as (typeof STEPS)[number])

  return (
    <>
      <Link href={href('/supplier-returns')} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        Supplier returns
      </Link>
      <PageHeader
        title={r.debitNoteNo ? `${r.code} · ${r.debitNoteNo}` : r.code}
        description={[r.supplier?.name, r.dispatchedAt ? `dispatched ${date(r.dispatchedAt)}` : 'not dispatched yet', r.creditNoteNo ? `credit note ${r.creditNoteNo}` : null].filter(Boolean).join(' · ')}
        actions={
          <>
            <StatusBadge label={RETURN_STATUS_LABEL[r.status] ?? r.status} tone={RETURN_TONE[r.status] ?? 'neutral'} />
            {can.cancel ? <Button variant="destructive-soft" onClick={() => actions.cancel(r)}><Ban />Cancel</Button> : null}
            {can.close ? <Button variant="destructive-soft" onClick={() => actions.close(r)}><XCircle />Close without credit</Button> : null}
            {can.pdf ? <Button variant="secondary" onClick={() => void actions.pdf(r)} disabled={downloading}><Download />{downloading ? 'Downloading…' : r.status === 'draft' ? 'Debit note (draft)' : 'Debit note'}</Button> : null}
            {can.edit ? <Button variant="secondary" asChild><Link href={href(`/supplier-returns/${encodeURIComponent(r.code)}/edit`)}><Pencil />Edit draft</Link></Button> : null}
            {can.dispatch ? <Button onClick={() => actions.dispatch(r)} disabled={short.length > 0}><Truck />Dispatch</Button> : null}
            {can.credit ? <Button variant="success" onClick={() => actions.credit(r)}><BadgeCheck />Mark credited</Button> : null}
          </>
        }
      />
      {step >= 0 ? (
        <ol className="mb-4 flex flex-wrap items-center gap-2 text-caption" aria-label="Return progress">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-2">
              <span className={i <= step ? 'rounded-full bg-brand-50 px-2.5 py-1 font-medium text-brand-700' : 'rounded-full bg-ink-50 px-2.5 py-1 text-ink-400'} aria-current={i === step ? 'step' : undefined}>
                {i + 1}. {s === 'draft' ? 'Draft' : s === 'dispatched' ? 'Dispatched (stock out)' : 'Credited'}
              </span>
              {i < STEPS.length - 1 ? <span className="h-px w-5 bg-ink-100" aria-hidden /> : null}
            </li>
          ))}
        </ol>
      ) : null}
      {r.status === 'draft' && !caps.poApprove && caps.poEdit ? <p className="mb-4 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700" role="status">A draft. Someone with approval rights (purchasing.approve) dispatches it; stock leaves only then.</p> : null}
      {short.length ? <p className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700" role="alert">{short.length === 1 ? `Batch ${short[0].batchNo} no longer has` : `${short.length} batches no longer have`} that many packs free (sold or reserved since). Edit the draft before dispatching.</p> : null}
      {r.recallCode ? (
        <p className="mb-4 flex items-center gap-2 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700" role="status">
          <ShieldAlert className="size-4 shrink-0" aria-hidden />
          Returning recalled stock for <Link href={href(`/recalls/${encodeURIComponent(r.recallCode)}`)} className="tnum font-medium underline">{r.recallCode}</Link>.
        </p>
      ) : null}
      {ended ? <p className="mb-4 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600" role="status">{r.status === 'closed' ? 'Closed without credit' : 'Cancelled'}: {ended}</p> : null}

      <StatRow count={money ? 4 : 2}>
        <StatTile label="Packs" value={count(r.packs)} hint={`${count(r.lines.length)} batch${r.lines.length === 1 ? '' : 'es'}`} />
        <StatTile label="Reasons" value={r.reasons.map((x) => RETURN_REASON_LABEL[x] ?? x).join(', ') || '—'} />
        {money && r.totals ? <StatTile label={r.status === 'draft' ? 'Value (estimate)' : 'Value at cost'} value={rupee2(r.totals.total)} hint={`Taxable ${rupee2(r.totals.taxable)} + GST ${rupee2(r.totals.gst)}${r.status === 'draft' ? ' · frozen on dispatch' : ''}`} /> : null}
        {money ? <StatTile label="Credited" value={r.creditedAmount !== null ? rupee2(r.creditedAmount) : '—'} hint={r.creditedAmount !== null && r.totals && r.creditedAmount < r.totals.total ? `${rupee2(r.totals.total - r.creditedAmount)} short of the value` : r.status === 'dispatched' ? 'waiting for the credit note' : undefined} alert={r.status === 'dispatched'} /> : null}
      </StatRow>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel className="self-start" title={`Lines (${count(r.lines.length)})`} description="One line per batch. Values at the batch’s landed cost (purchase rate after discount), before GST." flush>
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[620px] text-body-sm">
              <caption className="sr-only">Lines of {r.code}</caption>
              <thead>
                <tr className="border-b border-ink-50 text-left text-caption text-ink-400">
                  <th scope="col" className="py-2 pl-4 font-medium">Medicine · batch</th>
                  <th scope="col" className="px-3 py-2 font-medium">Expiry</th>
                  <th scope="col" className="px-3 py-2 font-medium">Reason</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Packs</th>
                  {money ? <th scope="col" className="px-3 py-2 text-right font-medium">Rate</th> : null}
                  <th scope="col" className="px-3 py-2 text-right font-medium">GST</th>
                  {money ? <th scope="col" className="py-2 pr-4 text-right font-medium">Value</th> : null}
                </tr>
              </thead>
              <tbody className="tnum divide-y divide-ink-50">
                {r.lines.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pl-4">
                      <Link href={href(`/inventory/${encodeURIComponent(l.medicineCode)}`)} className="font-medium text-ink-800 hover:text-brand-700 hover:underline">{l.name || l.medicineCode}</Link>
                      <div className="text-micro text-ink-400">{[l.pack, `batch ${l.batchNo}`, l.batchStatus === 'recalled' ? 'recalled' : l.batchStatus === 'quarantined' ? 'quarantined' : null].filter(Boolean).join(' · ')}</div>
                      {l.note ? <div className="text-micro text-ink-500">{l.note}</div> : null}
                    </td>
                    <td className="px-3 py-2"><ExpiryChip expiry={l.expiryDate} /></td>
                    <td className="px-3 py-2"><StatusBadge label={RETURN_REASON_LABEL[l.reason] ?? l.reason} tone={l.reason === 'recall' ? 'danger' : l.reason === 'expired' ? 'pending' : 'neutral'} /></td>
                    <td className="px-3 py-2 text-right">
                      {count(l.qty)}
                      {l.available !== null ? <div className={l.qty > l.available ? 'text-micro font-medium text-critical-700' : 'text-micro text-ink-400'}>{count(Math.max(0, l.available))} free now</div> : null}
                    </td>
                    {money ? <td className="px-3 py-2 text-right">{l.rate === null ? '—' : rupee2(l.rate)}</td> : null}
                    <td className="px-3 py-2 text-right">{l.gstRate}%</td>
                    {money ? <td className="py-2 pr-4 text-right font-medium">{l.value === null ? '—' : rupee2(l.value)}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <div className="min-w-0 space-y-4">
          <Panel title="Supplier">
            {r.supplier ? (
              <KV
                items={[
                  ['Name', <Link key="s" href={href(`/suppliers/${encodeURIComponent(r.supplier.code)}`)} className="text-brand-700 hover:underline">{r.supplier.name}</Link>],
                  ['GSTIN', r.supplier.gstin ?? '—'],
                  ['Phone', r.supplier.phone ?? '—'],
                  ['Email', r.supplier.email ?? '—'],
                ]}
              />
            ) : (
              <p className="text-body-sm text-ink-500">—</p>
            )}
            {r.notes ? <p className="mt-3 rounded-chip bg-ink-50 px-3 py-2 text-body-sm whitespace-pre-line text-ink-600">{r.notes}</p> : null}
          </Panel>
          <Panel title="Debit and credit">
            <KV
              items={[
                ['Debit note', r.debitNoteNo ? `${r.debitNoteNo}, ${date(r.debitNoteDate)}` : 'Issued on dispatch'],
                ['Credit note', r.creditNoteNo ? `${r.creditNoteNo}, ${date(r.creditNoteDate)}` : '—'],
                ['Created', [dateTime(r.createdAt), r.createdBy].filter((x) => x && x !== '—').join(' · ') || '—'],
                ...(r.dispatchedAt ? ([['Dispatched', [dateTime(r.dispatchedAt), r.dispatchedBy].filter(Boolean).join(' · ')]] as [string, string][]) : []),
                ...(r.dispatchNote ? ([['Dispatch note', r.dispatchNote]] as [string, string][]) : []),
                ...(r.creditedAt ? ([['Credited', [dateTime(r.creditedAt), r.creditedBy].filter(Boolean).join(' · ')]] as [string, string][]) : []),
                ...(r.closedAt ? ([['Closed', [dateTime(r.closedAt), r.closedBy].filter(Boolean).join(' · ')]] as [string, string][]) : []),
                ...(r.cancelledAt ? ([['Cancelled', [dateTime(r.cancelledAt), r.cancelledBy].filter(Boolean).join(' · ')]] as [string, string][]) : []),
              ]}
            />
          </Panel>
        </div>
      </div>
    </>
  )
}
