'use client'
import Link from 'next/link'
import { useCallback } from 'react'
import { ArrowLeft, Download } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState, KV, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { date, dateTime } from '@/lib/format'
import { COLLECTOR_LABEL, downloadStatement, getSettlement, SETTLEMENT_LABEL, SETTLEMENT_TONE, type Settlement } from '@/services/portal/finance'
import { paise } from '@/services/portal/returns'
import { MoneyRow, NoAccess, useCan } from '../wave5-ui'
import { directionText, NetCell, period } from './SettlementsScreen'

const pct = (bp: number) => `${(bp / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`
const minus = (p: number) => (p ? paise(-p) : paise(0))

/** The statement's arithmetic, top to bottom, exactly as the server settled it. */
function Breakdown({ s }: { s: Settlement }) {
  const t = s.totals
  const fees = t.commissionPaise - t.commissionReversedPaise
  return (
    <dl>
      <MoneyRow label={`Sales (${t.orders} order${t.orders === 1 ? '' : 's'}, incl. delivery fees)`} value={paise(t.salesPaise)} />
      <MoneyRow sub label="Paid online (KDC+ holds it)" value={paise(t.onlinePaise)} />
      <MoneyRow sub label="Cash collected by KDC+ agents" value={paise(t.codFleetPaise)} />
      <MoneyRow sub label="Cash collected by your riders" value={paise(t.codPharmacyPaise)} />
      <MoneyRow label={`Credit notes (${t.creditNotes} return${t.creditNotes === 1 ? '' : 's'} refunded)`} value={minus(t.creditNotesPaise)} negative={t.creditNotesPaise > 0} />
      <MoneyRow label="KDC+ commission" value={minus(t.commissionPaise)} negative={t.commissionPaise > 0} />
      {t.commissionReversedPaise ? <MoneyRow sub label="Commission reversed on returns" value={`+${paise(t.commissionReversedPaise)}`} /> : null}
      <MoneyRow label="Delivery-agent charges (KDC+ fleet)" hint={s.rates.fleetDeliveryCharge ? 'The delivery fee of orders a KDC+ agent delivered' : 'Not charged this period'} value={minus(t.fleetFeePaise)} negative={t.fleetFeePaise > 0} />
      <MoneyRow label={`GST on fees (${pct(s.rates.gstOnFeesBp)})`} hint={`On ${paise(fees + t.fleetFeePaise)} of commission and charges`} value={minus(t.gstOnFeesPaise)} negative={t.gstOnFeesPaise > 0} />
      <MoneyRow label={`TCS, GST s.52 (${pct(s.rates.tcsBp)})`} hint={`On net taxable value ${paise(t.taxablePaise)}`} value={minus(t.tcsPaise)} negative={t.tcsPaise > 0} />
      <MoneyRow label={`TDS, income tax s.194-O (${pct(s.rates.tdsBp)})`} value={minus(t.tdsPaise)} negative={t.tdsPaise > 0} />
      <MoneyRow strong label="Your entitlement" value={paise(t.entitlementPaise)} />
      <MoneyRow label="Less cash your riders kept" hint={t.cashRefundsByPharmacyPaise ? `${paise(t.codPharmacyPaise)} collected, less ${paise(t.cashRefundsByPharmacyPaise)} you refunded in cash` : undefined} value={minus(t.heldByPharmacyPaise)} negative={t.heldByPharmacyPaise > 0} />
      <MoneyRow strong label={<>Net payable <span className="font-normal text-ink-500">· {directionText(s.direction)}</span></>} value={<NetCell s={s} />} />
    </dl>
  )
}

export function PharmacySettlementDetailScreen({ code }: { code: string }) {
  const { ready, can } = useCan()
  const fetchOne = useCallback(() => getSettlement(code), [code])
  const res = useResource(fetchOne, code)
  const s = res.data

  if (ready && !can('finance.view')) return <><PageHeader title="Settlement" /><NoAccess what="settlements and payouts" /></>
  if (res.error) return <ErrorState message={res.errorStatus === 404 ? 'This statement wasn’t found. Drafts appear here once KDC+ approves them.' : res.error} onRetry={res.reload} />
  if (!s) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-80 w-full" />
      </div>
    )
  }
  const lines = s.lines ?? []
  return (
    <>
      <Link href="/pharmacy-portal/finance" className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        All settlements
      </Link>
      <PageHeader
        title={period(s)}
        description={`${s.code} · ${s.cycle === 'weekly' ? 'Weekly (Monday–Sunday)' : 'Monthly'} statement`}
        actions={
          <>
            <StatusBadge label={SETTLEMENT_LABEL[s.status]} tone={SETTLEMENT_TONE[s.status]} />
            <Button variant="secondary" onClick={() => void downloadStatement(s.code).catch((e) => toast.error(errorText(e)))}><Download />Statement PDF</Button>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel title="Breakdown">
          <Breakdown s={s} />
        </Panel>
        <div className="space-y-4">
          <Panel>
            <p className="text-caption font-medium text-ink-500">Net payable</p>
            <div className="mt-1"><NetCell s={s} large /></div>
            <p className="mt-0.5 text-body-sm text-ink-500">{directionText(s.direction)}</p>
          </Panel>
          <Panel title="Payment">
            <KV
              items={[
                ['Status', SETTLEMENT_LABEL[s.status]],
                ['Approved', dateTime(s.approvedAt)],
                ['Paid', s.paidAt ? date(s.paidAt) : s.status === 'approved' ? 'Not yet' : '—'],
                ['UTR', s.utr ?? '—'],
                ...(s.paymentNote ? ([['Note', s.paymentNote]] as [string, string][]) : []),
              ]}
            />
            <p className="mt-3 text-caption text-ink-400">TCS and TDS are deposited by KDC+ against your GSTIN and PAN; claim them in your returns.</p>
          </Panel>
        </div>
      </div>
      <Panel title="Lines" description={`${lines.length} order${lines.length === 1 ? '' : 's'} and credit notes settled in this statement. “Carried over” items are from before the period, not settled earlier.`} flush className="mt-4">
        <SimpleTable
          rows={lines}
          rowKey={(l) => `${l.kind}:${l.orderCode}:${l.reference ?? ''}`}
          caption="Settlement lines"
          emptyTitle="No lines"
          columns={[
            { key: 'ref', header: 'Order / credit note', cell: (l) => <div><Link href={`/pharmacy-portal/orders/${encodeURIComponent(l.orderCode)}`} className="tnum font-medium whitespace-nowrap text-brand-700 hover:underline">{l.orderCode}</Link>{l.kind === 'credit_note' ? <div className="tnum text-caption text-critical-700">Credit note {l.reference}</div> : null}{l.carriedOver ? <div className="text-caption text-ink-400">Carried over</div> : null}</div> },
            { key: 'at', header: 'Date', hideBelow: 'md', cell: (l) => <span className="tnum whitespace-nowrap">{date(l.at)}</span> },
            { key: 'collector', header: 'Collected by', hideBelow: 'lg', cell: (l) => (l.collector ? COLLECTOR_LABEL[l.collector] : '—') },
            { key: 'amount', header: 'Amount', align: 'right', cell: (l) => <span className={l.amountPaise < 0 ? 'text-critical-700' : 'text-ink-800'}>{paise(l.amountPaise)}</span> },
            { key: 'commission', header: 'Commission', align: 'right', hideBelow: 'sm', cell: (l) => paise(l.commissionPaise) },
            { key: 'fleet', header: 'Agent charge', align: 'right', hideBelow: 'lg', cell: (l) => (l.fleetFeePaise ? paise(l.fleetFeePaise) : '—') },
            { key: 'taxable', header: 'Taxable', align: 'right', hideBelow: 'lg', cell: (l) => paise(l.taxablePaise) },
            { key: 'held', header: 'Cash you hold', align: 'right', hideBelow: 'md', cell: (l) => (l.heldByPharmacyPaise ? paise(l.heldByPharmacyPaise) : '—') },
          ]}
        />
      </Panel>
    </>
  )
}
