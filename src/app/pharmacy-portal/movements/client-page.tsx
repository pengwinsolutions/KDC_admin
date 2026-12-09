'use client'
import { useSearchRecord } from '@/lib/static-route'
import { PharmacyMovementsScreen, type MovementTab } from '@/features/pharmacy-portal/MovementsScreen'

const TYPES: MovementTab[] = ['', 'receipt', 'reserve', 'release', 'dispatch', 'adjust_in', 'adjust_out', 'damage', 'expiry_writeoff', 'supplier_return', 'count_correction', 'opening', 'counter_sale', 'counter_void']
const day = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined)

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?medicineCode=` / `?batchId=` narrow the ledger (links from Inventory); `type`, `from`, `to`, `q`, `page` keep the view. */
export function ClientPage() {
  const sp = useSearchRecord()
  const medicineCode = one(sp.medicineCode)?.slice(0, 20)
  const batchId = one(sp.batchId)?.slice(0, 20)
  const type = (one(sp.type) ?? '') as MovementTab
  return (
    <PharmacyMovementsScreen
      key={`${medicineCode ?? ''}:${batchId ?? ''}:${type}`}
      medicineCode={medicineCode || undefined}
      batchId={batchId || undefined}
      initialType={TYPES.includes(type) ? type : ''}
      initialFrom={day(one(sp.from))}
      initialTo={day(one(sp.to))}
      initialSearch={one(sp.q)?.slice(0, 100) || undefined}
      initialPage={Number(one(sp.page)) || undefined}
    />
  )
}
