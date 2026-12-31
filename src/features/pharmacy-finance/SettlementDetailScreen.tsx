'use client'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { ArrowLeft, Ban, BadgeCheck, Banknote, Download, Info, RefreshCw } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { count, date, dateTime, humanize } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { approveSettlement, getSettlement, markSettlementPaid, moneyHistory, myAdminId, refreshSettlement, settlementPdf, voidSettlement, type MoneyEvent, type Settlement, type SettlementLine } from '@/services/pharmacy-money.service'
import { can } from '@/store/session.store'
import { confirmAction, openForm } from '@/store/overlay.store'
import { NeedsServer } from '../inventory/shared'
import { partnerHref } from '../pharmacy/PartnerSheet'
import { SETTLEMENTS_ROOT } from './SettlementsScreen'
import { DirectionChip, SettlementStatusBadge, bp, less, paise, periodLabel, todayIst, useDownload } from './ui'

const COLLECTOR: Record<string, { label: string; who: string }> = {
  kdc_online: { label: 'Paid online', who: 'KDC+ holds it' },
  kdc_fleet: { label: 'Cash · KDC+ agent', who: 'KDC+ holds it' },
  pharmacy_rider: { label: 'Cash · pharmacy rider', who: 'Pharmacy holds it' },
}

const ACTION_LABEL: Record<string, string> = {
  'pharmacy_settlement.drafted': 'Drafted',
  'pharmacy_settlement.generated': 'Generated',
  'pharmacy_settlement.recalculated': 'Recalculated',
  'pharmacy_settlement.approved': 'Approved',
  'pharmacy_settlement.paid': 'Marked paid',
  'pharmacy_settlement.voided': 'Voided',
}

const actor = (e: MoneyEvent) => e.actorName ?? e.actorEmail ?? (e.actorType === 'system' ? 'KDC+ (automatic)' : humanize(e.actorType))

/** One settlement: the full statement, its lines and the maker-checker actions. `/pharmacy/settlements/:code`. */
export function SettlementDetailScreen({ code }: { code: string }) {
  const fetcher = useCallback(() => getSettlement(code), [code])
  const res = useResource(fetcher, code)
  const [updated, setUpdated] = useState<Settlement | null>(null)
  const [tick, setTick] = useState(0)
  const me = useResource(myAdminId, 'me')
  const fetchHistory = useCallback(() => (can('audit_logs.view') ? moneyHistory('pharmacy_settlement', code) : Promise.resolve([] as MoneyEvent[])), [code])
  const history = useResource(fetchHistory, `${code}:${tick}`, { keepOnError: true })
  const dl = useDownload()

  if (!LIVE) return <NeedsServer what="Pharmacy settlements" />
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  const s = updated && updated.code === res.data?.code ? updated : res.data
  if (!s) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    )
  }

  const done = (next: Settlement) => {
    setUpdated(next)
    setTick((n) => n + 1)
  }
  const t = s.totals
  const nameOf = (id: number | null) => (id === null ? null : id === me.data ? 'you' : (history.data?.find((e) => e.actorUserId === id)?.actorName ?? 'another admin'))
  const draftedByMe = s.createdBy !== null && me.data !== null && s.createdBy === me.data

  const canEdit = can('payouts.edit')
  const canApprove = can('payouts.approve')
  const approveBlocked = !canApprove ? 'Approving needs the payouts.approve permission.' : draftedByMe ? 'You drafted this settlement. A different admin must approve it (maker-checker).' : null

  const recalc = () => confirmAction({ title: `Recalculate ${s.code}?`, description: 'Rebuilds the draft from scratch with the current orders, credit notes, rates and finance profile. Items settled elsewhere are not touched.', confirmLabel: 'Recalculate', onConfirm: async () => done(await act(() => refreshSettlement(s.code), 'Settlement recalculated')) })
  const approve = () =>
    confirmAction({
      title: `Approve ${s.code}?`,
      description: `${s.pharmacy.name}, ${periodLabel(s.periodStart, s.periodEnd)}: ${s.direction === 'to_pharmacy' ? `KDC+ pays ${paise(s.netPayablePaise)}` : s.direction === 'to_kdc' ? `the pharmacy pays KDC+ ${paise(Math.abs(s.netPayablePaise))}` : 'nothing to transfer'}. The pharmacy sees the statement once approved.`,
      confirmLabel: 'Approve',
      onConfirm: async () => done(await act(() => approveSettlement(s.code), 'Settlement approved')),
    })
  const paid = () =>
    openForm<{ utr: string; paidOn: string; note: string }>({
      title: `Mark ${s.code} paid`,
      description: s.direction === 'to_kdc' ? `The pharmacy transferred ${paise(Math.abs(s.netPayablePaise))} to KDC+. Enter the bank UTR of that transfer.` : s.direction === 'to_pharmacy' ? `KDC+ transferred ${paise(s.netPayablePaise)} to ${s.pharmacy.name}. Enter the bank UTR.` : 'Nothing to transfer: no UTR needed.',
      fields: [
        { name: 'utr', label: 'Bank UTR', required: s.netPayablePaise !== 0, placeholder: 'e.g. HDFCN52026112612345', validate: (v) => (v && !/^[A-Za-z0-9]{6,40}$/.test(String(v).trim()) ? 'UTR is 6–40 letters or digits.' : undefined) },
        { name: 'paidOn', label: 'Value date', type: 'date', required: true, validate: (v) => (String(v) < s.periodEnd ? `On or after ${date(s.periodEnd)}.` : String(v) > todayIst() ? 'Can’t be in the future.' : undefined) },
        { name: 'note', label: 'Note', type: 'textarea', full: true, placeholder: 'Optional, e.g. NEFT from the HDFC current account' },
      ],
      initial: { paidOn: todayIst() },
      submitLabel: 'Mark paid',
      onSubmit: async (v) => done(await act(() => markSettlementPaid(s.code, { utr: v.utr ? v.utr.toUpperCase() : undefined, paidOn: v.paidOn, note: v.note || undefined }), 'Settlement marked paid')),
    })
  const voidIt = () => confirmAction({ title: `Void ${s.code}?`, description: 'Its orders and credit notes are released and go into the next settlement generated for this pharmacy.', destructive: true, confirmLabel: 'Void settlement', reason: { label: 'Reason', placeholder: 'e.g. Wrong cycle; regenerating monthly' }, onConfirm: async (reason) => done(await act(() => voidSettlement(s.code, reason), 'Settlement voided')) })

  const lines = s.lines ?? []
  const carried = lines.filter((l) => l.carriedOver).length
  const net = s.netPayablePaise

  return (
    <>
      <Link href={SETTLEMENTS_ROOT} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        Pharmacy settlements
      </Link>
      <PageHeader
        title={s.pharmacy.name}
        description={`${s.code} · ${periodLabel(s.periodStart, s.periodEnd)} · ${s.cycle === 'weekly' ? 'Weekly (Mon–Sun)' : 'Monthly'}`}
        actions={
          <>
            <SettlementStatusBadge status={s.status} />
            <Button variant="secondary" onClick={() => void dl.run('pdf', () => settlementPdf(s.code), `${s.code}.pdf`)} disabled={dl.busy === 'pdf'}><Download />{dl.busy === 'pdf' ? 'Downloading…' : 'Statement PDF'}</Button>
            {canEdit && s.status === 'draft' ? <Button variant="secondary" onClick={recalc}><RefreshCw />Recalculate</Button> : null}
            {canEdit && (s.status === 'draft' || s.status === 'approved') ? <Button variant="destructive-soft" onClick={voidIt}><Ban />Void</Button> : null}
            {s.status === 'draft' ? (
              <span title={approveBlocked ?? undefined}>
                <Button onClick={approve} disabled={Boolean(approveBlocked) || me.data === null}><BadgeCheck />Approve</Button>
              </span>
            ) : null}
            {s.status === 'approved' && canApprove ? <Button variant="success" onClick={paid}><Banknote />Mark paid</Button> : null}
          </>
        }
      />
      {s.status === 'draft' && approveBlocked ? (
        <p className="mb-4 flex items-start gap-2 rounded-chip bg-caution-50 px-3 py-2 text-body-sm text-caution-700" role="status">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {approveBlocked}
        </p>
      ) : null}
      {s.status === 'void' ? <p className="mb-4 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600" role="status">Voided{s.voidReason ? `: ${s.voidReason}` : ''}. Its items were released to the next settlement.</p> : null}

      {/* Hero: the one number that matters, then where it comes from. */}
      <section className="mb-4 grid gap-3 rounded-card bg-white p-5 shadow-tile md:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))]" aria-label="Summary">
        <div className="min-w-0 md:border-r md:border-ink-50 md:pr-4">
          <div className="text-caption font-medium text-ink-500">Net payable</div>
          <div className={cn('tnum mt-1 font-display text-[32px] leading-10 font-bold', s.direction === 'to_kdc' ? 'text-caution-700' : 'text-ink-900')}>{paise(Math.abs(net))}</div>
          <DirectionChip direction={s.direction} className="mt-1" />
        </div>
        <Figure label="Sales" value={paise(t.salesPaise)} hint={`${count(t.orders)} orders delivered`} />
        <Figure label="Returns credited" value={paise(t.creditNotesPaise)} hint={`${count(t.creditNotes)} credit note${t.creditNotes === 1 ? '' : 's'}`} />
        <Figure label="Cash held by pharmacy" value={paise(t.heldByPharmacyPaise)} hint="its riders collected, less its cash refunds" />
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <Panel title="Statement" description="Every figure is in rupees and paise, computed once on the period totals.">
            <Statement s={s} />
          </Panel>
          <Panel title="Who collected the money" description="Online payments and cash collected by KDC+ delivery agents are with KDC+; cash collected by the pharmacy’s own riders is already with the pharmacy.">
            <Collection s={s} />
          </Panel>
        </div>
        <div className="min-w-0 space-y-4">
          <Panel title="Status">
            <KV
              className="sm:grid-cols-1"
              items={[
                ['Drafted', `${dateTime(s.createdAt)} · ${s.createdBy === null ? 'KDC+ (automatic, after the period ended)' : nameOf(s.createdBy)}`],
                ['Approved', s.approvedAt ? `${dateTime(s.approvedAt)}${s.approvedBy !== null ? ` · ${nameOf(s.approvedBy)}` : ''}` : s.status === 'void' ? '—' : 'Waiting for a second admin'],
                ['Paid', s.paidAt ? `${date(s.paidAt)}${s.paidBy !== null ? ` · recorded by ${nameOf(s.paidBy)}` : ''}` : '—'],
                ['Bank UTR', s.utr ? <span key="u" className="font-medium">{s.utr}</span> : '—'],
                ...(s.paymentNote ? ([['Payment note', s.paymentNote]] as [string, string][]) : []),
                ['Pharmacy', !can('pharmacy.view') ? s.pharmacy.name : <Link key="p" href={`${partnerHref(s.pharmacy.code)}?tab=finance`} className="text-brand-700 hover:underline">{s.pharmacy.name}</Link>],
              ]}
            />
          </Panel>
          <Panel title="Rates used" description="Snapshot when the draft was built (Settings → Pharmacy money, and the pharmacy’s finance profile).">
            <KV
              items={[
                ['GST on fees', bp(s.rates.gstOnFeesBp)],
                ['TCS (s.52 CGST)', s.rates.tcsBp ? bp(s.rates.tcsBp) : 'Exempt'],
                ['TDS (s.194-O)', s.rates.tdsBp ? bp(s.rates.tdsBp) : 'Exempt'],
                ['Delivery-agent charge', s.rates.fleetDeliveryCharge ? 'Charged' : 'Not charged'],
              ]}
            />
          </Panel>
          {history.data?.length ? (
            <Panel title="History">
              <ol className="relative space-y-3 border-l border-ink-100 pl-4" aria-label={`History of ${s.code}`}>
                {history.data.map((e) => (
                  <li key={e.id} className="relative">
                    <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-brand-500 ring-2 ring-white" aria-hidden />
                    <div className="text-body-sm font-medium text-ink-800">{ACTION_LABEL[e.action] ?? humanize(e.action.split('.').pop() ?? e.action)}</div>
                    <div className="text-caption text-ink-400">{dateTime(e.createdAt)} · {actor(e)}</div>
                    {typeof e.changes?.reason === 'string' ? <div className="text-caption text-ink-600">{e.changes.reason}</div> : null}
                  </li>
                ))}
              </ol>
            </Panel>
          ) : null}
        </div>
      </div>
        <Panel className="mt-4" title={`Lines (${count(lines.length)})`} description={carried ? `${carried} carried over from earlier periods (not settled before).` : 'Each delivered order and each refunded credit note is settled exactly once.'} flush>
          <SimpleTable
            rows={lines}
            rowKey={(l) => `${l.kind}:${l.reference ?? ''}:${l.orderCode}`}
            caption={`Lines of ${s.code}`}
            emptyTitle="No orders in this period"
            emptyBody="Nothing was delivered or credited for this pharmacy in the period."
            columns={lineColumns}
          />
        </Panel>
    </>
  )
}

function Figure({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-caption font-medium text-ink-500">{label}</div>
      <div className="tnum mt-1 font-display text-[20px] leading-7 font-bold text-ink-900">{value}</div>
      {hint ? <div className="truncate text-caption text-ink-400">{hint}</div> : null}
    </div>
  )
}

/** The settlement as a statement: from sales to entitlement, then less the cash the pharmacy holds. */
function Statement({ s }: { s: Settlement }) {
  const t = s.totals
  const rows: { label: string; hint?: string; value: string; kind?: 'sub' | 'total' | 'muted' }[] = [
    { label: 'Sales', hint: `${count(t.orders)} delivered orders, delivery fee included`, value: paise(t.salesPaise) },
    { label: 'Credit notes (returns)', hint: `${count(t.creditNotes)} refunded`, value: less(t.creditNotesPaise) },
    { label: 'KDC+ commission', value: less(t.commissionPaise) },
    { label: 'Commission reversed on returns', value: t.commissionReversedPaise ? `+${paise(t.commissionReversedPaise)}` : paise(0), kind: 'muted' },
    { label: 'Delivery-agent charges', hint: 'delivery fee of orders KDC+ agents delivered', value: less(t.fleetFeePaise) },
    { label: `GST on fees @ ${bp(s.rates.gstOnFeesBp)}`, hint: 'on commission (net of reversals) and delivery-agent charges', value: less(t.gstOnFeesPaise) },
    { label: `TCS @ ${bp(s.rates.tcsBp)}`, hint: `on net taxable ${paise(t.taxablePaise)}${s.rates.tcsBp ? '' : ' · exempt'}`, value: less(t.tcsPaise) },
    { label: `TDS @ ${bp(s.rates.tdsBp)}`, hint: `s.194-O on net taxable${s.rates.tdsBp ? '' : ' · exempt'}`, value: less(t.tdsPaise) },
    { label: 'Pharmacy’s entitlement', value: paise(t.entitlementPaise), kind: 'sub' },
    { label: 'Cash collected by pharmacy riders', value: less(t.codPharmacyPaise) },
    { label: 'Cash refunds paid by the pharmacy', value: t.cashRefundsByPharmacyPaise ? `+${paise(t.cashRefundsByPharmacyPaise)}` : paise(0), kind: 'muted' },
    { label: s.direction === 'to_kdc' ? 'Net payable (pharmacy pays KDC+)' : 'Net payable to pharmacy', value: paise(s.netPayablePaise), kind: 'total' },
  ]
  return (
    <dl className="tnum divide-y divide-ink-50 text-body-sm">
      {rows.map((r) => (
        <div key={r.label} className={cn('flex items-baseline justify-between gap-4 py-2', r.kind === 'sub' && 'bg-ink-50/60 -mx-5 px-5 font-semibold', r.kind === 'total' && '-mx-5 rounded-b-card bg-brand-50/70 px-5 py-3')}>
          <dt className="min-w-0">
            <span className={cn(r.kind === 'total' ? 'font-display text-[15px] font-bold text-ink-900' : r.kind === 'muted' ? 'text-ink-500' : 'text-ink-700')}>{r.label}</span>
            {r.hint ? <span className="block text-caption text-ink-400">{r.hint}</span> : null}
          </dt>
          <dd className={cn('shrink-0 text-right', r.kind === 'total' ? 'font-display text-[18px] font-bold text-ink-900' : r.kind === 'sub' ? 'text-ink-900' : r.value.startsWith('−') ? 'text-ink-700' : r.kind === 'muted' ? 'text-vital-700' : 'text-ink-800')}>{r.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Collection({ s }: { s: Settlement }) {
  const t = s.totals
  const parts = [
    { label: 'Online', who: 'KDC+', value: t.onlinePaise, cls: 'bg-brand-600' },
    { label: 'Cash · KDC+ agents', who: 'KDC+', value: t.codFleetPaise, cls: 'bg-brand-300' },
    { label: 'Cash · pharmacy riders', who: 'Pharmacy', value: t.codPharmacyPaise, cls: 'bg-caution-500' },
  ]
  const total = parts.reduce((n, p) => n + p.value, 0)
  return (
    <div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-ink-50" aria-hidden>
        {total ? parts.map((p) => <div key={p.label} className={p.cls} style={{ width: `${(p.value / total) * 100}%` }} />) : null}
      </div>
      <ul className="mt-3 grid gap-3 sm:grid-cols-3">
        {parts.map((p) => (
          <li key={p.label} className="min-w-0">
            <div className="flex items-center gap-1.5 text-caption text-ink-500"><span className={cn('size-2 rounded-full', p.cls)} aria-hidden />{p.label}</div>
            <div className="tnum mt-0.5 font-medium text-ink-900">{paise(p.value)}</div>
            <div className="text-caption text-ink-400">{p.who} holds it{total ? ` · ${Math.round((p.value / total) * 100)}%` : ''}</div>
          </li>
        ))}
      </ul>
    </div>
  )
}

const lineColumns = [
  {
    key: 'ref',
    header: 'Order / credit note',
    cell: (l: SettlementLine) => (
      <div className="min-w-0">
        {can('pharmacy.view') ? <Link href={`/pharmacy?order=${encodeURIComponent(l.orderCode)}`} className="tnum font-medium whitespace-nowrap text-brand-700 hover:underline">{l.orderCode}</Link> : <span className="tnum font-medium whitespace-nowrap">{l.orderCode}</span>}
        <div className="tnum text-caption whitespace-nowrap text-ink-400">
          {l.kind === 'credit_note' ? <span className="font-medium text-caution-700">Credit note {l.reference}</span> : l.reference ?? 'Order'}
          {l.carriedOver ? <span className="ml-1.5 rounded bg-ink-50 px-1 text-micro font-medium text-ink-500">carried over</span> : null}
        </div>
      </div>
    ),
  },
  { key: 'at', header: 'Date', hideBelow: 'md' as const, cell: (l: SettlementLine) => <span className="tnum whitespace-nowrap">{date(l.at)}</span> },
  { key: 'collector', header: 'Collected', hideBelow: 'lg' as const, cell: (l: SettlementLine) => (l.collector ? <span className="whitespace-nowrap" title={COLLECTOR[l.collector]?.who}>{COLLECTOR[l.collector]?.label ?? l.collector}</span> : <span className="text-ink-300">—</span>) },
  { key: 'amount', header: 'Amount', align: 'right' as const, cell: (l: SettlementLine) => <span className={cn('tnum', l.kind === 'credit_note' && 'text-caution-700')}>{l.kind === 'credit_note' ? less(Math.abs(l.amountPaise)) : paise(l.amountPaise)}</span> },
  { key: 'commission', header: 'Commission', align: 'right' as const, hideBelow: 'md' as const, cell: (l: SettlementLine) => <span className="tnum text-ink-500">{paise(l.commissionPaise)}</span> },
  { key: 'fleet', header: 'Agent fee', align: 'right' as const, hideBelow: 'lg' as const, cell: (l: SettlementLine) => <span className="tnum text-ink-500">{l.fleetFeePaise ? paise(l.fleetFeePaise) : '—'}</span> },
  { key: 'held', header: 'Held by pharmacy', align: 'right' as const, hideBelow: 'lg' as const, cell: (l: SettlementLine) => <span className="tnum text-ink-500">{l.heldByPharmacyPaise ? paise(l.heldByPharmacyPaise) : '—'}</span> },
]
