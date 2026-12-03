'use client'
import { useSearchRecord } from '@/lib/static-route'
import { GstScreen } from '@/features/pharmacy-finance/GstScreen'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?pharmacy=<code>&month=YYYY-MM&register=sales|purchases&view=documents|hsn|rate`. */
export function ClientPage() {
  const sp = useSearchRecord()
  const register = one(sp.register) === 'purchases' ? 'purchases' : 'sales'
  const view = one(sp.view)
  return <GstScreen initialPharmacy={one(sp.pharmacy) || ''} initialMonth={one(sp.month)} initialRegister={register} initialView={view === 'hsn' || view === 'rate' ? view : 'documents'} />
}
