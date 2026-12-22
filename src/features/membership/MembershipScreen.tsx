'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Ban, CalendarPlus, Crown, Eye, Gem, Gift, PiggyBank, RefreshCw, Repeat, TimerReset } from 'lucide-react'
import { RankedBars } from '@/components/charts/kit'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { KV, PageHeader, Panel, PersonCell, SectionTitle, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, date, rupee, rupeeCompact } from '@/lib/format'
import { opts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { cancelMember, extendMember, getMembershipStats, listMembers, setAutoRenew } from '@/services/membership.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Member } from '@/types'
import { findAndGive } from './give'

/** Plans come from the server (with the stats), so a new or renamed plan shows up here. */
const filtersFor = (plans: { code: string; name: string }[]): FilterDef[] => [
  { key: 'status', label: 'Statuses', options: opts(['active', 'expiring', 'expired', 'cancelled']) },
  { key: 'planId', label: 'Plans', options: plans.map((p) => ({ value: p.code, label: p.name })) },
  { key: 'autoRenew', label: 'Auto-renew', options: [{ value: 'true', label: 'On' }, { value: 'false', label: 'Off' }] },
]
const totalSaved = (m: Member) => m.saved.consultations + m.saved.pharmacy + m.saved.diagnostics

const columns: Column<Member>[] = [
  { key: 'name', header: 'Subscriber', sortable: true, cell: (m) => <PersonCell name={m.name} sub={m.id} gold />, csv: (m) => m.name },
  { key: 'planName', header: 'Plan', sortable: true, cell: (m) => m.planName, csv: (m) => m.planName },
  { key: 'discount', header: 'Rate', sortable: true, align: 'right', hideBelow: 'md', cell: (m) => `${m.discount}%`, csv: (m) => m.discount },
  { key: 'startedAt', header: 'Since', sortable: true, hideBelow: 'lg', cell: (m) => <span className="whitespace-nowrap">{date(m.startedAt)}</span>, csv: (m) => date(m.startedAt) },
  { key: 'renewsAt', header: 'Renews', sortable: true, hideBelow: 'md', cell: (m) => <span className="whitespace-nowrap">{date(m.renewsAt)}</span>, csv: (m) => date(m.renewsAt) },
  { key: 'pricePaid', header: 'Paid', sortable: true, align: 'right', hideBelow: 'lg', cell: (m) => (m.pricePaid ? rupee(m.pricePaid) : 'Free'), csv: (m) => m.pricePaid },
  { key: 'saved', header: 'Saved', align: 'right', hideBelow: 'xl', cell: (m) => rupee(totalSaved(m)), csv: totalSaved },
  { key: 'autoRenew', header: 'Auto-renew', hideBelow: 'lg', cell: (m) => (m.autoRenew ? 'On' : 'Off'), csv: (m) => (m.autoRenew ? 'On' : 'Off') },
  { key: 'status', header: 'Status', sortable: true, cell: (m) => <StatusBadge status={m.status} />, csv: (m) => m.status },
]

export function MembershipScreen() {
  const [selected, setSelected] = useState<Member | null>(null)
  const [signal, reload] = useReloader()
  const stats = useResource(getMembershipStats, String(signal))
  const refresh = () => {
    reload()
    setSelected(null)
  }

  const extend = (m: Member) =>
    openForm<{ months: number }>({
      title: `Extend ${m.name}’s subscription`, description: `Currently renews on ${date(m.renewsAt)}.`,
      fields: [{ name: 'months', label: 'Extend by (months)', type: 'number', required: true, min: 1, max: 12, full: true }],
      initial: { months: 3 }, submitLabel: 'Extend',
      onSubmit: async ({ months }) => { await act(() => extendMember(m.id, months), `Extended by ${months} months`); refresh() },
    })
  const cancel = (m: Member) =>
    confirmAction({ title: `Cancel ${m.name}’s subscription?`, description: 'Subscriber pricing stops immediately.', confirmLabel: 'Cancel subscription', destructive: true, reason: { label: 'Reason', options: opts(['not_using_benefits', 'switched_provider', 'price', 'requested_by_subscriber']) }, onConfirm: async (reason) => { await act(() => cancelMember(m.id, reason.replace(/_/g, ' ')), 'Subscription cancelled'); refresh() } })
  const toggleRenew = (m: Member) => fire(() => setAutoRenew(m.id, !m.autoRenew), `Auto-renew ${m.autoRenew ? 'off' : 'on'}`, refresh)

  // Extend, auto-renew and cancel are membership.edit's.
  const canEdit = can('membership.edit')
  // Only a running subscription can be extended, renewed or cancelled.
  const running = (m: Member) => m.status === 'active' || m.status === 'expiring'
  const actions = (m: Member): RowAction[] => [
    { label: 'View subscriber', icon: Eye, onSelect: () => setSelected(m) },
    ...(canEdit && running(m) ? [
      { label: 'Extend', icon: CalendarPlus, onSelect: () => extend(m) },
      { label: m.autoRenew ? 'Turn off auto-renew' : 'Turn on auto-renew', icon: RefreshCw, onSelect: () => toggleRenew(m) },
      { label: 'Cancel subscription', icon: Ban, destructive: true, onSelect: () => cancel(m) },
    ] : []),
  ]

  const s = stats.data
  return (
    <>
      <PageHeader title="KDC+ Plus subscribers" description="Everyone on a subscription plan, bought or given by KDC+." actions={<><Button variant="gold" asChild><Link href="/subscriptions/plans"><Gem />Manage plans</Link></Button>{canEdit && can('patients.view') ? <Button onClick={() => findAndGive(refresh)}><Gift />Give subscription</Button> : null}</>} />
      <StatRow loading={!s}>
        {s ? (
          <>
            <StatTile label="Active subscribers" value={count(s.active)} hint={`+${count(s.newLast30)} in 30 days`} icon={Crown} gold />
            <StatTile label="Expiring in 21 days" value={count(s.expiring)} icon={TimerReset} />
            <StatTile label="Auto-renew" value={`${s.autoRenewPct}%`} hint="Of active subscribers" icon={Repeat} />
            <StatTile label="Saved by subscribers" value={rupeeCompact(s.savedTotal)} hint={`${rupeeCompact(s.revenue)} plan revenue`} icon={PiggyBank} />
          </>
        ) : null}
      </StatRow>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
        <DataTable fetcher={listMembers} columns={columns} rowKey={(m) => m.id} filters={filtersFor(stats.data?.byPlan ?? [])} searchPlaceholder="Search subscriber, ID, mobile" onRowClick={setSelected} actions={actions} reloadSignal={signal} defaultSort={{ key: 'renewsAt', dir: 'asc' }} exportName="kdc-subscribers" emptyTitle="No subscribers yet" />
        <Panel title="Subscribers by plan" description="Active and expiring" className="h-fit">
          {s ? <RankedBars data={s.byPlan.map((p) => ({ name: p.name, value: p.members }))} color="#C9A646" /> : <Skeleton className="h-28" />}
        </Panel>
      </div>
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? (
          <SheetContent title={selected.name} description={selected.id} badge={<StatusBadge status={selected.status} />} footer={canEdit && running(selected) ? <>
            <Button variant="secondary" onClick={() => toggleRenew(selected)}><RefreshCw />{selected.autoRenew ? 'Turn off auto-renew' : 'Turn on auto-renew'}</Button>
            <Button variant="destructive-soft" onClick={() => cancel(selected)}><Ban />Cancel</Button>
            <Button onClick={() => extend(selected)}><CalendarPlus />Extend</Button>
          </> : undefined}>
            <KV items={[['Plan', selected.planName], ['Subscriber rate', `${selected.discount}%`], ['Price paid', selected.pricePaid ? rupee(selected.pricePaid) : 'Free, given by KDC+'], ['Mobile', selected.mobile], ['City', selected.city], ['Since', date(selected.startedAt)], ['Renews', date(selected.renewsAt)], ['Auto-renew', selected.autoRenew ? 'On' : 'Off']]} />
            {selected.cancelReason ? <p className="mt-3 rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-600">Cancelled: {selected.cancelReason}</p> : null}
            <SectionTitle>Savings to date</SectionTitle>
            <dl className="tnum space-y-1 text-body-sm">
              <div className="flex justify-between"><dt className="text-ink-500">Consultations</dt><dd>{rupee(selected.saved.consultations)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Pharmacy</dt><dd>{rupee(selected.saved.pharmacy)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Diagnostics</dt><dd>{rupee(selected.saved.diagnostics)}</dd></div>
              <div className="flex justify-between border-t border-ink-50 pt-1 font-medium text-gold-700"><dt>Total saved</dt><dd>{rupee(totalSaved(selected))}</dd></div>
            </dl>
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}
