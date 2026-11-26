'use client'
import { Pencil, Pill } from 'lucide-react'
import { ErrorState, KV, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { act } from '@/lib/task'
import { getPharmacyMoneySettings, setPharmacyMoneySettings, type PharmacyMoneySettings, type SettlementCycle } from '@/services/pharmacy-money.service'
import { can } from '@/store/session.store'
import { openForm } from '@/store/overlay.store'

/**
 * Settings → Configuration → Pharmacy money (Healthcare → pharmacyMoney on the server): return
 * window, substitution expiry, settlement cycle and the rates settlements use. Live only.
 */
const load = () => (LIVE ? getPharmacyMoneySettings() : Promise.resolve(null))

export function PharmacyMoneyPanel() {
  const res = useResource(load, 'pharmacy-money')
  if (!LIVE) return null
  const s = res.data
  const edit = (cur: PharmacyMoneySettings) =>
    openForm<Omit<PharmacyMoneySettings, 'settlementCycle'> & { settlementCycle: string }>({
      title: 'Edit pharmacy money',
      description: 'Rates apply to settlements drafted from now on (each settlement keeps a snapshot of the rates it used).',
      fields: [
        { name: 'returnWindowDays', label: 'Return window (days after delivery)', type: 'number', required: true, min: 0, max: 90 },
        { name: 'changeExpiryMinutes', label: 'Substitution offer expires (min)', type: 'number', required: true, min: 5, max: 1440 },
        { name: 'settlementCycle', label: 'Settlement cycle', type: 'select', required: true, options: [{ value: 'weekly', label: 'Weekly (Monday–Sunday)' }, { value: 'monthly', label: 'Monthly (calendar month)' }] },
        { name: 'gstOnFeesPercent', label: 'GST on KDC+ fees (%)', type: 'number', required: true, min: 0, max: 100 },
        { name: 'tcsPercent', label: 'TCS, s.52 CGST (%)', type: 'number', required: true, min: 0, max: 5 },
        { name: 'tdsPercent', label: 'TDS, s.194-O (%)', type: 'number', required: true, min: 0, max: 5 },
        { name: 'fleetDeliveryCharge', label: 'Charge the delivery fee when a KDC+ agent delivered', type: 'switch', full: true },
      ],
      initial: cur as unknown as Record<string, string | number | boolean>,
      submitLabel: 'Save',
      onSubmit: async (v) => {
        await act(() => setPharmacyMoneySettings({ ...v, settlementCycle: v.settlementCycle as SettlementCycle }), 'Pharmacy money saved')
        res.reload()
      },
    })

  return (
    <Panel
      title={<span className="flex items-center gap-2"><Pill className="size-4 text-ink-300" />Pharmacy money</span>}
      description="Partner pharmacy returns, substitutions and settlements."
      actions={s && can('settings.edit') ? <Button variant="secondary" size="sm" onClick={() => edit(s)} aria-label="Edit pharmacy money"><Pencil />Edit</Button> : undefined}
    >
      {res.error ? (
        <ErrorState message={res.error} onRetry={res.reload} />
      ) : !s ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <KV
          items={[
            ['Return window', `${s.returnWindowDays} days after delivery`],
            ['Substitution offer expires', `${s.changeExpiryMinutes} min`],
            ['Settlement cycle', s.settlementCycle === 'weekly' ? 'Weekly (Mon–Sun)' : 'Monthly'],
            ['GST on KDC+ fees', `${s.gstOnFeesPercent}%`],
            ['TCS (s.52 CGST)', `${s.tcsPercent}%`],
            ['TDS (s.194-O)', `${s.tdsPercent}%`],
            ['Delivery-agent charge', s.fleetDeliveryCharge ? 'On' : 'Off'],
          ]}
        />
      )}
    </Panel>
  )
}
