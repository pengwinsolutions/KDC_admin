'use client'
import Link from 'next/link'
import { useCallback } from 'react'
import { ArrowRight, FileSpreadsheet, Pencil, Undo2, Wallet } from 'lucide-react'
import { KV, SectionTitle, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { act } from '@/lib/task'
import { getFinanceProfile, getPharmacyMoneySettings, listSettlements, partnerCommission, setFinanceProfile, type FinanceProfile, type SettlementCycle } from '@/services/pharmacy-money.service'
import { can } from '@/store/session.store'
import { openForm } from '@/store/overlay.store'
import { RETURNS_ROOT } from '../pharmacy-returns/ReturnsScreen'
import { SETTLEMENTS_ROOT, settlementHref } from './SettlementsScreen'
import { DirectionChip, SettlementStatusBadge, paise, periodLabel } from './ui'

const CYCLE_LABEL: Record<SettlementCycle, string> = { weekly: 'Weekly (Monday–Sunday)', monthly: 'Monthly (calendar month)' }

/**
 * Partner page → Finance: the pharmacy's finance profile (settlement cycle override, TCS / TDS
 * exemptions), its commission, and its latest settlements. payouts.view; editing payouts.edit.
 */
export function FinanceProfileTab({ code, name, commissionPct }: { code: string; name: string; commissionPct: number }) {
  const allowed = can('payouts.view')
  const fetchProfile = useCallback(() => (allowed ? getFinanceProfile(code) : Promise.resolve(null)), [code, allowed])
  const profile = useResource(fetchProfile, code)
  const fetchDefaults = useCallback(() => (can('settings.view') ? getPharmacyMoneySettings() : Promise.resolve(null)), [])
  const defaults = useResource(fetchDefaults, 'pharmacy-money', { keepOnError: true })
  const fetchRecent = useCallback(() => (allowed ? listSettlements({ page: 1, pageSize: 5, filters: { pharmacy: code } }) : Promise.resolve(null)), [code, allowed])
  const recent = useResource(fetchRecent, code)
  const fetchCommission = useCallback(() => partnerCommission(code).catch(() => ({ pct: commissionPct, isDefault: false })), [code, commissionPct])
  const commission = useResource(fetchCommission, `${code}:${commissionPct}`).data

  if (!allowed) return <p className="py-6 text-body-sm text-ink-500">Settlements and the finance profile need the payouts.view permission.</p>
  if (profile.error) return <p className="py-6 text-body-sm text-critical-700">{profile.error}</p>
  const p = profile.data
  if (!p) return <Skeleton className="mt-4 h-48 w-full" />

  const edit = (cur: FinanceProfile) =>
    openForm<{ settlementCycle: string; tcsExempt: boolean; tdsExempt: boolean }>({
      title: `Finance profile · ${name}`,
      description: 'Applies to settlements drafted from now on. Exemptions need the certificate on file (lower-deduction certificate for TDS, unregistered supplier for TCS). Every change is audited.',
      fields: [
        { name: 'settlementCycle', label: 'Settlement cycle', type: 'select', full: true, options: [{ value: '', label: `Platform default${defaults.data ? ` (${defaults.data.settlementCycle})` : ''}` }, { value: 'weekly', label: CYCLE_LABEL.weekly }, { value: 'monthly', label: CYCLE_LABEL.monthly }] },
        { name: 'tcsExempt', label: 'TCS exempt (s.52 CGST Act)', type: 'switch', full: true },
        { name: 'tdsExempt', label: 'TDS exempt (s.194-O)', type: 'switch', full: true },
      ],
      initial: { settlementCycle: cur.settlementCycle ?? '', tcsExempt: cur.tcsExempt, tdsExempt: cur.tdsExempt },
      submitLabel: 'Save profile',
      onSubmit: async (v) => {
        await act(() => setFinanceProfile(code, { settlementCycle: (v.settlementCycle || null) as SettlementCycle | null, tcsExempt: v.tcsExempt, tdsExempt: v.tdsExempt }), 'Finance profile saved')
        profile.reload()
      },
    })

  const d = defaults.data
  return (
    <div className="pt-2">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <SectionTitle className="mt-2 mb-0">Finance profile</SectionTitle>
        {can('payouts.edit') ? <Button variant="secondary" size="sm" onClick={() => edit(p)}><Pencil />Edit profile</Button> : null}
      </div>
      <KV
        items={[
          ['Commission', <span key="c">{commission?.pct ?? commissionPct}% of medicines (subtotal less member saving) <span className="text-caption text-ink-400">· {commission?.isDefault ? 'platform default; set its own in Edit partner' : 'set in Edit partner'}</span></span>],
          ['Settlement cycle', <span key="s">{CYCLE_LABEL[p.effectiveCycle]} {p.settlementCycle ? <StatusBadge label="Override" tone="info" /> : <span className="text-caption text-ink-400">· platform default</span>}</span>],
          ['TCS (s.52 CGST)', p.tcsExempt ? <StatusBadge key="t" label="Exempt" tone="pending" /> : `${d ? `${d.tcsPercent}%` : 'Platform rate'} of net taxable value`],
          ['TDS (s.194-O)', p.tdsExempt ? <StatusBadge key="d" label="Exempt" tone="pending" /> : `${d ? `${d.tdsPercent}%` : 'Platform rate'} of net taxable value`],
          ...(d ? ([['GST on KDC+ fees', `${d.gstOnFeesPercent}% on commission and delivery-agent charges`], ['Delivery-agent charge', d.fleetDeliveryCharge ? 'Delivery fee charged when a KDC+ agent delivered' : 'Not charged']] as [string, string][]) : []),
        ]}
      />

      <div className="mt-6 mb-2 flex flex-wrap items-center justify-between gap-2">
        <SectionTitle className="mt-0 mb-0">Latest settlements</SectionTitle>
        <Link href={`${SETTLEMENTS_ROOT}?pharmacy=${encodeURIComponent(code)}`} className="inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">All settlements<ArrowRight className="size-3.5" /></Link>
      </div>
      <div className="-mx-5">
        <SimpleTable
          rows={recent.data?.rows ?? null}
          loading={!recent.data}
          error={recent.error}
          onRetry={recent.reload}
          rowKey={(s) => s.code}
          href={(s) => settlementHref(s.code)}
          caption={`Settlements of ${name}`}
          emptyTitle="No settlements yet"
          emptyBody="Drafted automatically after each period ends."
          columns={[
            { key: 'code', header: 'Settlement', cell: (s) => <span className="tnum whitespace-nowrap">{s.code}</span> },
            { key: 'period', header: 'Period', cell: (s) => <span className="tnum whitespace-nowrap">{periodLabel(s.periodStart, s.periodEnd)}</span> },
            { key: 'net', header: 'Net', align: 'right', cell: (s) => <span className="tnum font-medium">{paise(Math.abs(s.netPayablePaise))}</span> },
            { key: 'dir', header: 'Direction', hideBelow: 'md', cell: (s) => <DirectionChip direction={s.direction} /> },
            { key: 'status', header: 'Status', cell: (s) => <SettlementStatusBadge status={s.status} /> },
          ]}
        />
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {can('reports.view') ? <Button variant="secondary" size="sm" asChild><Link href={`/pharmacy/gst?pharmacy=${encodeURIComponent(code)}`}><FileSpreadsheet />GST registers</Link></Button> : null}
        <Button variant="secondary" size="sm" asChild><Link href={`${RETURNS_ROOT}?pharmacy=${encodeURIComponent(code)}`}><Undo2 />Returns</Link></Button>
        <Button variant="secondary" size="sm" asChild><Link href={`${SETTLEMENTS_ROOT}?pharmacy=${encodeURIComponent(code)}`}><Wallet />Settlements</Link></Button>
      </div>
    </div>
  )
}
