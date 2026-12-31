'use client'
import { useState } from 'react'
import Link from 'next/link'
import { CheckCheck, CircleAlert, CreditCard, Eye, Percent, RotateCcw, Undo2 } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { KV, PageHeader, PersonCell, StatRow, StatTile, StatusBadge, statusLabel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { dateTime, percent, rupee, rupeeCompact, count } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { getPaymentStats, listTransactions, reconcileTransaction, refundTransaction } from '@/services/payments.service'
import { openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Transaction } from '@/types'

const filters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: opts(['paid', 'pending', 'failed', 'refunded', 'partially_refunded']) },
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
  const refundable = (t: Transaction) => t.status === 'paid' || t.status === 'partially_refunded'
  const refund = (t: Transaction) => {
    const consultation = t.type === 'Consultation'
    const left = Math.round((t.amount - (t.refundedAmount ?? 0)) * 100) / 100
    openForm<{ amount: number; reason: string; reverseDoctorEarning?: boolean }>({
      title: `Refund up to ${rupee(left)}?`,
      description: `Back to ${t.patientName} via ${t.method}, within 3 working days.`,
      fields: [
        { name: 'amount', label: 'Amount (₹)', type: 'number', required: true, min: 1, max: left, hint: `Up to ${rupee(left)}; less for a partial refund.`, validate: (v) => (Number(v) > left ? `At most ${rupee(left)}` : Number(v) < 1 ? 'At least ₹1' : !/^\d+(\.\d{1,2})?$/.test(String(v)) ? 'At most 2 decimals' : undefined) },
        { name: 'reason', label: 'Reason', type: 'select', required: true, full: true, options: plainOpts(['Service not delivered', 'Duplicate payment', 'Requested by patient', 'Goodwill']) },
        ...(consultation ? [{ name: 'reverseDoctorEarning', label: 'Also take the fee back from the doctor’s earnings', type: 'switch' as const, full: true, hint: 'In proportion to the amount refunded. Leave on when the consultation didn’t happen or was charged twice; turn off for goodwill refunds.' }] : []),
      ],
      initial: { amount: left, ...(consultation ? { reverseDoctorEarning: true } : {}) },
      submitLabel: 'Refund',
      onSubmit: async ({ amount, reason, reverseDoctorEarning }) => {
        const value = Number(amount)
        await act(() => refundTransaction(t.id, reason, { refundedSoFar: t.refundedAmount ?? 0, reverseDoctorEarning: consultation && Boolean(reverseDoctorEarning), ...(value < left ? { amount: value } : {}) }), value < left ? `Refund of ${rupee(value)} issued` : 'Refund issued')
        refresh()
      },
    })
  }
  const reconcile = (t: Transaction) => fire(() => reconcileTransaction(t.id), (r) => (r.status === 'paid' ? 'Payment confirmed: marked paid' : `Payment provider reports: ${statusLabel(r.status).toLowerCase()}`), refresh)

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
    ...(canRefund && refundable(t) ? [{ label: 'Issue refund', icon: Undo2, destructive: true, onSelect: () => refund(t) }] : []),
    ...(canReconcile && (t.status === 'failed' || t.status === 'pending') ? [{ label: 'Check with payment provider', icon: CheckCheck, onSelect: () => reconcile(t) }] : []),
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
          <SheetContent title={rupee(selected.amount)} description={selected.id} badge={<StatusBadge status={selected.status} />} footer={canRefund && refundable(selected) ? <Button variant="destructive-soft" onClick={() => refund(selected)}><Undo2 />Issue refund</Button> : canReconcile && (selected.status === 'failed' || selected.status === 'pending') ? <Button onClick={() => reconcile(selected)}><CheckCheck />Check with payment provider</Button> : undefined}>
            <KV items={[['Patient', selected.patientName], ['For', selected.title], ['Type', selected.type], ['Reference', selected.ref], ['Method', selected.method], ...(selected.refundedAmount ? [['Refunded', rupee(selected.refundedAmount)] as [string, string]] : []), ['Gateway reference', selected.gatewayRef], ['Date', dateTime(selected.at)], ['Refunded on', dateTime(selected.refundedAt)]]} />
            {selected.failureReason ? <p className="mt-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Failed: {selected.failureReason}</p> : null}
            {selected.refundReason ? <p className="mt-3 rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-600">Refund reason: {selected.refundReason}</p> : null}
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}
