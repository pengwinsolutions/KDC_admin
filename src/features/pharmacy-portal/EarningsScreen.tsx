'use client'
import { useCallback, useState } from 'react'
import { Banknote, Percent, ShoppingBag, Wallet } from 'lucide-react'
import { PageHeader, Panel, StatRow, StatTile } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Input, Label } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { count, date, rupee, toDateInput } from '@/lib/format'
import { getEarnings } from '@/services/portal/pharmacy'

const daysAgo = (n: number) => toDateInput(new Date(Date.now() - n * 86_400_000).toISOString())

/** Owner only: orders, gross sales, KDC+ commission and net payout for a date range. */
export function PharmacyEarningsScreen() {
  const [from, setFrom] = useState(() => daysAgo(29))
  const [to, setTo] = useState(() => daysAgo(0))
  const valid = Boolean(from && to && from <= to)
  const fetchEarnings = useCallback(() => (valid ? getEarnings(from, to) : Promise.resolve(null)), [from, to, valid])
  const res = useResource(fetchEarnings, `${from}:${to}`)
  const e = res.data

  return (
    <>
      <PageHeader title="Earnings" description="Delivered orders in the period, after KDC+ commission." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor="from">From</Label>
          <Input id="from" type="date" value={from} max={to || undefined} onChange={(ev) => setFrom(ev.target.value)} className="tnum w-auto" />
        </div>
        <div>
          <Label htmlFor="to">To</Label>
          <Input id="to" type="date" value={to} min={from || undefined} max={daysAgo(0)} onChange={(ev) => setTo(ev.target.value)} className="tnum w-auto" />
        </div>
        {!valid ? <p className="pb-2 text-caption text-critical-700" role="alert">Choose a start date on or before the end date.</p> : null}
      </div>
      <StatRow loading={valid && !e && !res.error}>
        {e ? (
          <>
            <StatTile label="Orders" value={count(e.orders)} icon={ShoppingBag} />
            <StatTile label="Gross sales" value={rupee(e.gross)} icon={Banknote} />
            <StatTile label="KDC+ commission" value={rupee(e.commission)} icon={Percent} />
            <StatTile label="Net to you" value={rupee(e.net)} icon={Wallet} />
          </>
        ) : null}
      </StatRow>
      <Panel title="By day" flush>
        <SimpleTable
          rows={valid ? (e?.rows ?? null) : []}
          loading={res.loading}
          error={res.error}
          onRetry={res.reload}
          rowKey={(r) => r.date}
          caption="Earnings by day"
          emptyTitle="No earnings in this period"
          columns={[
            { key: 'date', header: 'Date', cell: (r) => <span className="tnum whitespace-nowrap">{date(r.date)}</span> },
            { key: 'orders', header: 'Orders', align: 'right', cell: (r) => count(r.orders) },
            { key: 'gross', header: 'Gross', align: 'right', cell: (r) => rupee(r.gross) },
            { key: 'commission', header: 'Commission', align: 'right', hideBelow: 'sm', cell: (r) => rupee(r.commission) },
            { key: 'net', header: 'Net', align: 'right', cell: (r) => rupee(r.net) },
          ]}
        />
      </Panel>
    </>
  )
}
