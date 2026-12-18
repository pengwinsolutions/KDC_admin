'use client'
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { Banknote, CalendarPlus, CheckCircle2, CircleAlert, XCircle, Eye, HandCoins, Landmark, PauseCircle, Play, RotateCcw, Send } from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { KV, PageHeader, PersonCell, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { count, date, dateTime, rupee, rupeeCompact } from '@/lib/format'
import { opts } from '@/lib/options'
import { act } from '@/lib/task'
import { getPayoutBankDetails, getPayoutStats, holdPayout, listPayoutCycles, listPayouts, markPayoutFailed, markPayoutPaid, releasePayout, releasePayouts, runPayoutCycle } from '@/services/payouts.service'
import { countBankAccountsToVerify } from '@/services/finance-ops.service'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Payout } from '@/types'

type BankDetails = Awaited<ReturnType<typeof getPayoutBankDetails>>

/** The statuses the server releases from (a processing payout is already sent). */
const canRelease = (p: Payout) => p.status === 'scheduled' || p.status === 'on_hold' || p.status === 'failed'

export function PayoutsScreen() {
  const [selected, setSelectedRow] = useState<Payout | null>(null)
  const [bankDetails, setBankDetails] = useState<{ id: string; details: BankDetails } | null>(null)
  const setSelected = (p: Payout | null) => {
    setSelectedRow(p)
    setBankDetails(null)
  }
  const [signal, reload] = useReloader()
  const stats = useResource(getPayoutStats, String(signal))
  const fetchCycles = useCallback(() => listPayoutCycles(), [])
  const cycles = useResource(fetchCycles, String(signal))
  // Payouts go only to verified accounts: the queue of accounts waiting for a check.
  const fetchToVerify = useCallback(() => (LIVE ? countBankAccountsToVerify() : Promise.resolve(0)), [])
  const toVerify = useResource(fetchToVerify, String(signal))
  const canApprove = can('payouts.approve')
  const canEdit = can('payouts.edit')
  const refresh = () => {
    reload()
    setSelected(null)
  }

  const filters: FilterDef[] = [
    { key: 'status', label: 'Statuses', options: opts(['scheduled', 'processing', 'paid', 'failed', 'on_hold']) },
    { key: 'cycle', label: 'Cycles', options: (cycles.data ?? []).map((c) => ({ value: c, label: `Cycle ${date(c)}` })) },
  ]

  const release = (p: Payout) => confirmAction({ title: `Release ${rupee(p.net)} to ${p.doctorName}?`, description: p.status === 'failed' || !p.bank ? 'Sent to the doctor’s current verified bank account (open the payout for its details).' : `Sent to ${p.bank}, or to the doctor’s current verified account if they have changed it since.`, confirmLabel: 'Release payout', onConfirm: async () => { await act(() => releasePayout(p.id), 'Payout released'); refresh() } })
  const paid = (p: Payout) => confirmAction({ title: `Mark ${p.id} paid?`, description: `${rupee(p.net)} to ${p.doctorName}. Enter the bank’s UTR for the transfer.`, confirmLabel: 'Mark paid', reason: { label: 'Bank UTR', placeholder: 'e.g. HDFCN52026111412345', validate: (v) => (/^[A-Za-z0-9]{8,30}$/.test(v) ? undefined : 'A UTR is 8–30 letters or digits, no spaces.') }, onConfirm: async (utr) => { await act(() => markPayoutPaid(p.id, utr.trim().toUpperCase()), 'Payout marked paid'); refresh() } })
  const failed = (p: Payout) => confirmAction({ title: `Mark ${p.id} failed?`, description: 'The bank returned the transfer. It can be released again.', confirmLabel: 'Mark failed', destructive: true, reason: { label: 'Reason', placeholder: 'e.g. Account closed' }, onConfirm: async (reason) => { await act(() => markPayoutFailed(p.id, reason), 'Payout marked failed'); refresh() } })
  const showAccount = (p: Payout) => confirmAction({ title: `Show the full account for ${p.id}?`, description: 'For making the transfer by hand. Every view is recorded in the audit log.', confirmLabel: 'Show account', onConfirm: async () => { const details = await act(() => getPayoutBankDetails(p.id), 'Account shown. This view is in the audit log.'); setBankDetails({ id: p.id, details }) } })
  const hold = (p: Payout) => confirmAction({ title: `Hold payout ${p.id}?`, confirmLabel: 'Place on hold', reason: { label: 'Reason', placeholder: 'Why is this payout on hold?' }, onConfirm: async (reason) => { await act(() => holdPayout(p.id, reason), 'Payout on hold'); refresh() } })

  const columns: Column<Payout>[] = [
    { key: 'doctorName', header: 'Doctor', sortable: true, cell: (p) => <PersonCell name={p.doctorName} sub={p.id} />, csv: (p) => p.doctorName },
    { key: 'cycle', header: 'Cycle', sortable: true, hideBelow: 'md', cell: (p) => <span className="whitespace-nowrap">{date(p.cycle)}</span>, csv: (p) => date(p.cycle) },
    { key: 'consults', header: 'Consults', sortable: true, align: 'right', hideBelow: 'xl', cell: (p) => count(p.consults), csv: (p) => p.consults },
    { key: 'gross', header: 'Gross', sortable: true, align: 'right', hideBelow: 'lg', cell: (p) => rupee(p.gross), csv: (p) => p.gross },
    { key: 'commission', header: 'Platform fee', sortable: true, align: 'right', hideBelow: 'xl', cell: (p) => `−${rupee(p.commission)}`, csv: (p) => p.commission },
    { key: 'tds', header: 'TDS 194J', sortable: true, align: 'right', hideBelow: 'lg', cell: (p) => `−${rupee(p.tds)}`, csv: (p) => p.tds },
    { key: 'net', header: 'Net payout', sortable: true, align: 'right', cell: (p) => <span className="font-medium">{rupee(p.net)}</span>, csv: (p) => p.net },
    { key: 'bank', header: 'Bank', hideBelow: 'xl', cell: (p) => <span className="line-clamp-1">{p.bank}</span>, csv: (p) => p.bank },
    { key: 'status', header: 'Status', sortable: true, cell: (p) => <StatusBadge status={p.status} />, csv: (p) => p.status },
  ]

  const actions = (p: Payout): RowAction[] => [
    { label: 'View payout', icon: Eye, onSelect: () => setSelected(p) },
    ...(canApprove && canRelease(p) ? [{ label: p.status === 'failed' ? 'Retry payout' : 'Release payout', icon: p.status === 'failed' ? RotateCcw : Play, onSelect: () => release(p) }] : []),
    ...(canApprove && p.status === 'processing' ? [{ label: 'Mark paid (UTR)', icon: CheckCircle2, onSelect: () => paid(p) }, { label: 'Mark failed', icon: XCircle, onSelect: () => failed(p) }] : []),
    ...(canEdit && (p.status === 'scheduled' || p.status === 'failed') ? [{ label: 'Place on hold', icon: PauseCircle, onSelect: () => hold(p) }] : []),
  ]

  const runCycle = () =>
    confirmAction({ title: 'Generate a payout cycle?', description: 'Builds a payout cycle dated today from cleared earnings. Doctors without a verified bank account are put on hold.', confirmLabel: 'Generate cycle', onConfirm: async () => { await act(() => runPayoutCycle(), (r) => `${r.count} payouts built for ${date(r.cycle)}. Any on hold need a verified bank account.`); reload() } })

  const s = stats.data
  return (
    <>
      <PageHeader title="Payouts" description="Weekly settlements to doctors, net of platform fee and TDS under Section 194J." actions={<>
        {LIVE ? <Button variant="secondary" asChild><Link href="/finance/bank-accounts"><Banknote />Bank accounts{toVerify.data ? ` · ${count(toVerify.data)} to verify` : ''}</Link></Button> : null}
        {canEdit ? <Button onClick={runCycle}><CalendarPlus />Generate cycle</Button> : null}
      </>} />
      <StatRow loading={!s}>
        {s ? (
          <>
            <StatTile label="Scheduled" value={rupeeCompact(s.scheduled)} hint={`${count(s.scheduledCount)} payouts`} icon={HandCoins} />
            <StatTile label="Failed" value={count(s.failed)} icon={CircleAlert} alert={s.failed > 0} />
            <StatTile label="On hold" value={count(s.onHold)} icon={PauseCircle} />
            <StatTile label="TDS deducted" value={rupeeCompact(s.tds)} hint={`${rupeeCompact(s.paid)} paid out`} icon={Landmark} />
          </>
        ) : null}
      </StatRow>
      <DataTable
        fetcher={listPayouts}
        columns={columns}
        rowKey={(p) => p.id}
        filters={filters}
        searchPlaceholder="Search doctor, payout ID, UTR"
        onRowClick={setSelected}
        actions={actions}
        reloadSignal={signal}
        defaultSort={{ key: 'cycle', dir: 'desc' }}
        exportName={can('payouts.approve') ? 'kdc-payouts' : undefined}
        emptyTitle="No payouts"
        bulkActions={canApprove ? (rows, clear) => {
          const eligible = rows.filter(canRelease)
          return (
            <Button size="sm" disabled={!eligible.length} onClick={() => confirmAction({ title: `Release ${eligible.length} payouts?`, description: `Total ${rupee(eligible.reduce((n, p) => n + p.net, 0))}.`, confirmLabel: 'Release all', onConfirm: async () => {
              const { skipped } = await act(() => releasePayouts(eligible.map((p) => p.id)), (r) => `${r.released} payouts released`)
              if (skipped.length) toast.warning(`${skipped.length} not released`, { description: skipped.join('\n'), descriptionClassName: 'whitespace-pre-line', duration: 20_000 })
              clear()
              reload()
            } })}>
              <Send />
              Release {eligible.length}
            </Button>
          )
        } : undefined}
      />
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? (
          <SheetContent title={selected.doctorName} description={`${selected.id} · cycle ${date(selected.cycle)}`} badge={<StatusBadge status={selected.status} />} footer={<>
            {canEdit && (selected.status === 'scheduled' || selected.status === 'failed') ? <Button variant="secondary" onClick={() => hold(selected)}><PauseCircle />Place on hold</Button> : null}
            {canApprove && canRelease(selected) ? <Button onClick={() => release(selected)}><Play />{selected.status === 'failed' ? 'Retry' : 'Release'}</Button> : null}
            {canApprove && selected.status === 'processing' ? <><Button variant="secondary" onClick={() => failed(selected)}><XCircle />Mark failed</Button><Button onClick={() => paid(selected)}><CheckCircle2 />Mark paid</Button></> : null}
          </>}>
            <KV items={[['Consultations', count(selected.consults)], ['Gross fees', rupee(selected.gross)], ['Platform fee', `−${rupee(selected.commission)}`], ['TDS 194J', `−${rupee(selected.tds)}`], ['Net payout', rupee(selected.net)], ['Bank account', selected.bank], ['IFSC', selected.ifsc], ['UTR', selected.utr ?? '—'], ['Paid on', dateTime(selected.paidAt)]]} />
            {canApprove && (selected.status === 'processing' || canRelease(selected)) ? (
              bankDetails?.id === selected.id ? (
                <div className="mt-3"><KV items={[['Account holder', bankDetails.details.holder], ['Account number', <span key="n" className="tnum select-all">{bankDetails.details.accountNumber}</span>], ['IFSC', bankDetails.details.ifsc], ['Bank', bankDetails.details.bankName ?? '—'], ['Branch', bankDetails.details.branch ?? '—']]} /></div>
              ) : <Button className="mt-3" variant="secondary" size="sm" onClick={() => showAccount(selected)}><Landmark />Show full account</Button>
            ) : null}
            {selected.note ? <p className="mt-3 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">{selected.note}</p> : null}
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}
