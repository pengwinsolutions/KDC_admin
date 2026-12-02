'use client'
import { useState } from 'react'
import Link from 'next/link'
import { CheckCheck, CircleAlert, CreditCard, Eye, Percent, RotateCcw, Undo2 } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { KV, PageHeader, PersonCell, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { dateTime, percent, rupee, rupeeCompact, count } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { getPaymentStats, listTransactions, reconcileTransaction, refundTransaction } from '@/services/payments.service'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Transaction } from '@/types'

const filters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: opts(['paid', 'pending', 'failed', 'refunded']) },
  { key: 'type', label: 'Types', options: [...plainOpts(['Consultation', 'Pharmacy', 'Diagnostics']), { value: 'Membership', label: 'Subscription' }] },
  { key: 'window', label: 'Periods', options: [{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }] },
]

export function TransactionsScreen() {
  const [selected, setSelected] = useState<Transaction | null>(null)
  const [signal, reload] = useReloader()
  const canRefund = can('payments.approve')
  const canReconcile = can('payments.edit')
  const stats = useResource(getPaymentStats, String(signal))
  const refresh = () => {
    reload()
    setSelected(null)
  }
  const refund = (t: Transaction) =>
    confirmAction({ title: `Refund ${rupee(t.amount)}?`, description: `Back to ${t.patientName} via ${t.method}, within 3 working days.`, confirmLabel: 'Refund', destructive: true, reason: { label: 'Reason', options: plainOpts(['Service not delivered', 'Duplicate payment', 'Requested by patient', 'Goodwill']) }, onConfirm: async (reason) => { await act(() => refundTransaction(t.id, reason), 'Refund issued'); refresh() } })
  const reconcile = (t: Transaction) => fire(() => reconcileTransaction(t.id), 'Marked as paid', refresh)

  const columns: Column<Transaction>[] = [
    { key: 'id', header: 'Transaction', sortable: true, cell: (t) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{t.id}</span>, csv: (t) => t.id },
    { key: 'patientName', header: 'Patient', sortable: true, cell: (t) => <PersonCell name={t.patientName} />, csv: (t) => t.patientName },
    { key: 'title', header: 'For', hideBelow: 'lg', cell: (t) => <span className="line-clamp-1">{t.title}</span>, csv: (t) => t.title },
    { key: 'type', header: 'Type', sortable: true, hideBelow: 'md', cell: (t) => (t.type === 'Membership' ? <StatusBadge label="Subscription" tone="gold" /> : t.type), csv: (t) => (t.type === 'Membership' ? 'Subscription' : t.type) },
    { key: 'method', header: 'Method', hideBelow: 'xl', cell: (t) => <span className="line-clamp-1">{t.method}</span>, csv: (t) => t.method },
    { key: 'at', header: 'Date', sortable: true, hideBelow: 'md', cell: (t) => <span className="whitespace-nowrap">{dateTime(t.at)}</span>, csv: (t) => dateTime(t.at) },
    { key: 'amount', header: 'Amount', sortable: true, align: 'right', cell: (t) => rupee(t.amount), csv: (t) => t.amount },
    { key: 'status', header: 'Status', sortable: true, cell: (t) => <StatusBadge status={t.status} />, csv: (t) => t.status },
  ]

  const actions = (t: Transaction): RowAction[] => [
    { label: 'View transaction', icon: Eye, onSelect: () => setSelected(t) },
    ...(canRefund && t.status === 'paid' ? [{ label: 'Issue refund', icon: Undo2, destructive: true, onSelect: () => refund(t) }] : []),
    ...(canReconcile && (t.status === 'failed' || t.status === 'pending') ? [{ label: 'Mark paid after reconciliation', icon: CheckCheck, onSelect: () => reconcile(t) }] : []),
  ]

  const s = stats.data
  return (
    <>
      <PageHeader title="Transactions" description="Payments across consultations, pharmacy, diagnostics and subscriptions." actions={<Button variant="secondary" asChild><Link href="/finance/refunds"><RotateCcw />Refunds</Link></Button>} />
      <StatRow loading={!s}>
        {s ? (
          <>
            <StatTile label="Collected (30 days)" value={rupeeCompact(s.collected)} icon={CreditCard} />
            <StatTile label="Success rate" value={percent(s.successRate, 1)} icon={Percent} />
            <StatTile label="Refunded (30 days)" value={rupeeCompact(s.refunded)} icon={RotateCcw} />
            <StatTile label="Failed payments" value={count(s.failed)} hint={`${rupeeCompact(s.pending)} pending`} icon={CircleAlert} alert={s.failed > 0} />
          </>
        ) : null}
      </StatRow>
      <DataTable fetcher={listTransactions} columns={columns} rowKey={(t) => t.id} filters={filters} searchPlaceholder="Search ID, patient, reference" onRowClick={setSelected} actions={actions} reloadSignal={signal} defaultSort={{ key: 'at', dir: 'desc' }} exportName={can('payments.approve') ? 'kdc-transactions' : undefined} emptyTitle="No transactions" />
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? (
          <SheetContent title={rupee(selected.amount)} description={selected.id} badge={<StatusBadge status={selected.status} />} footer={canRefund && selected.status === 'paid' ? <Button variant="destructive-soft" onClick={() => refund(selected)}><Undo2 />Issue refund</Button> : canReconcile && (selected.status === 'failed' || selected.status === 'pending') ? <Button onClick={() => reconcile(selected)}><CheckCheck />Mark paid after reconciliation</Button> : undefined}>
            <KV items={[['Patient', selected.patientName], ['For', selected.title], ['Type', selected.type], ['Reference', selected.ref], ['Method', selected.method], ['Gateway reference', selected.gatewayRef], ['Date', dateTime(selected.at)], ['Refunded on', dateTime(selected.refundedAt)]]} />
            {selected.failureReason ? <p className="mt-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Failed: {selected.failureReason}</p> : null}
            {selected.refundReason ? <p className="mt-3 rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-600">Refund reason: {selected.refundReason}</p> : null}
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}
