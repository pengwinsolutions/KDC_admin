'use client'
import { useState } from 'react'
import Link from 'next/link'
import { CheckCheck, CreditCard, Eye, RotateCcw } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { EmptyState, KV, PageHeader, PersonCell, StatusBadge, type Tone } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useReloader } from '@/hooks/useReloader'
import { LIVE } from '@/lib/api/config'
import { dateTime, humanize, rupee } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { completeRefund, listRefunds, retryRefund, type Refund, type RefundStatus } from '@/services/finance-ops.service'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'

const STATUS: Record<RefundStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Queued', tone: 'pending' },
  processing: { label: 'With the provider', tone: 'info' },
  processed: { label: 'Refunded', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  manual_pending: { label: 'Cash to hand back', tone: 'pending' },
  manual_done: { label: 'Refunded manually', tone: 'success' },
}
const filters: FilterDef[] = [{ key: 'status', label: 'Statuses', options: (Object.keys(STATUS) as RefundStatus[]).map((value) => ({ value, label: STATUS[value].label })) }]
const badge = (r: Refund) => <StatusBadge label={STATUS[r.status].label} tone={STATUS[r.status].tone} />

/**
 * Every refund: provider refunds are retried automatically; one that failed for good
 * can be queued again (Retry), and a cash refund is closed with the receipt or UTR it
 * was handed back with (Mark done); a failed one paid some other way is closed with its
 * reference (Mark refunded outside KDC+). All need payments.approve.
 */
export function RefundsScreen() {
  const [selected, setSelected] = useState<Refund | null>(null)
  const [signal, reload] = useReloader()
  const canApprove = can('payments.approve')
  const refresh = () => {
    reload()
    setSelected(null)
  }

  const retry = (r: Refund) => fire(() => retryRefund(r.code), 'Refund queued again', refresh)
  const done = (r: Refund) =>
    confirmAction({
      title: `Mark ${r.code} done?`,
      description: `${rupee(r.amount)} handed back to ${r.patient.name ?? r.patient.code}. Enter the bank UTR or the cash receipt number.`,
      confirmLabel: 'Mark done',
      reason: { label: 'UTR or receipt number', placeholder: 'e.g. HDFCN52026111412345', validate: (v) => (v.length < 3 || v.length > 80 ? 'Enter 3–80 characters.' : undefined) },
      onConfirm: async (reference) => {
        await act(() => completeRefund(r.code, reference.trim()), 'Refund marked done')
        refresh()
      },
    })
  // A failed provider refund the team paid some other way (bank transfer, the old provider's dashboard).
  const outside = (r: Refund) =>
    confirmAction({
      title: `Mark ${r.code} refunded outside KDC+?`,
      description: `Only once ${rupee(r.amount)} has reached ${r.patient.name ?? r.patient.code} another way. The refund closes and won’t be retried. Recorded in the audit log.`,
      confirmLabel: 'Mark refunded',
      destructive: true,
      reason: { label: 'Reference or note', placeholder: 'e.g. NEFT UTR HDFCN52026111412345', validate: (v) => (v.trim().length < 3 || v.trim().length > 80 ? 'Enter 3–80 characters.' : undefined) },
      onConfirm: async (reference) => {
        await act(() => completeRefund(r.code, reference.trim()), 'Refund marked refunded outside KDC+')
        refresh()
      },
    })

  const columns: Column<Refund>[] = [
    { key: 'code', header: 'Refund', cell: (r) => <div className="min-w-0"><p className="tnum font-medium whitespace-nowrap text-ink-700">{r.code}</p><p className="tnum text-caption text-ink-500">{r.transaction}</p></div>, csv: (r) => r.code },
    { key: 'patient', header: 'Patient', cell: (r) => <PersonCell name={r.patient.name ?? r.patient.code} sub={r.patient.code} />, csv: (r) => r.patient.name ?? r.patient.code },
    { key: 'purpose', header: 'For', hideBelow: 'lg', cell: (r) => <span className="line-clamp-1">{humanize(r.purpose)}{r.ref ? ` · ${r.ref}` : ''}</span>, csv: (r) => `${r.purpose} ${r.ref ?? ''}`.trim() },
    { key: 'createdAt', header: 'Started', hideBelow: 'md', cell: (r) => <span className="whitespace-nowrap">{dateTime(r.createdAt)}</span>, csv: (r) => dateTime(r.createdAt) },
    { key: 'attempts', header: 'Attempts', align: 'right', hideBelow: 'xl', cell: (r) => r.attempts, csv: (r) => r.attempts },
    { key: 'amount', header: 'Amount', align: 'right', cell: (r) => rupee(r.amount), csv: (r) => r.amount },
    { key: 'status', header: 'Status', cell: badge, csv: (r) => r.status },
  ]

  const actions = (r: Refund): RowAction[] => [
    { label: 'View refund', icon: Eye, onSelect: () => setSelected(r) },
    ...(canApprove && r.status === 'failed' ? [{ label: 'Retry refund', icon: RotateCcw, onSelect: () => retry(r) }, { label: 'Mark refunded outside KDC+', icon: CheckCheck, onSelect: () => outside(r) }] : []),
    ...(canApprove && r.status === 'manual_pending' ? [{ label: 'Mark done', icon: CheckCheck, onSelect: () => done(r) }] : []),
  ]

  const header = <PageHeader title="Refunds" description="Refunds to patients. Failed provider refunds can be retried; cash refunds are closed with the UTR or receipt they were handed back with." actions={can('payments.view') ? <Button variant="secondary" asChild><Link href="/finance/transactions"><CreditCard />Transactions</Link></Button> : undefined} />
  if (!LIVE) return <>{header}<EmptyState title="Refunds need the KDC+ server" body="Refund records are kept by the KDC+ backend. Connect the panel to a server to see them." /></>
  return (
    <>
      {header}
      <DataTable fetcher={listRefunds} columns={columns} rowKey={(r) => r.code} filters={filters} searchPlaceholder="Search refund, transaction, order, patient" onRowClick={setSelected} actions={actions} reloadSignal={signal} exportName={can('payments.approve') ? 'kdc-refunds' : undefined} emptyTitle="No refunds" />
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? (
          <SheetContent
            title={rupee(selected.amount)}
            description={`${selected.code} · ${selected.transaction}`}
            badge={badge(selected)}
            footer={canApprove && selected.status === 'failed' ? <><Button variant="secondary" onClick={() => outside(selected)}><CheckCheck />Refunded outside KDC+</Button><Button onClick={() => retry(selected)}><RotateCcw />Retry refund</Button></> : canApprove && selected.status === 'manual_pending' ? <Button onClick={() => done(selected)}><CheckCheck />Mark done</Button> : undefined}
          >
            <KV items={[['Patient', `${selected.patient.name ?? '—'} (${selected.patient.code})`], ['For', `${humanize(selected.purpose)}${selected.ref ? ` · ${selected.ref}` : ''}`], ['Reason', selected.reason ?? '—'], ['Started by', selected.initiatedBy ? humanize(selected.initiatedBy) : '—'], ['Attempts', String(selected.attempts)], ['Provider refund', selected.providerRefundId ?? '—'], ['Reference', selected.reference ?? '—'], ['Started', dateTime(selected.createdAt)], ['Completed', dateTime(selected.processedAt)]]} />
            {selected.lastError ? <p className="mt-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Last error: {selected.lastError}</p> : null}
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}
