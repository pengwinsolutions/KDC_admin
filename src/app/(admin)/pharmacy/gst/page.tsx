import type { Metadata } from 'next'
import { GstScreen } from '@/features/pharmacy-finance/GstScreen'

export const metadata: Metadata = { title: 'Pharmacy GST registers' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?pharmacy=<code>&month=YYYY-MM&register=sales|purchases&view=documents|hsn|rate`. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const register = one(sp.register) === 'purchases' ? 'purchases' : 'sales'
  const view = one(sp.view)
  return <GstScreen initialPharmacy={one(sp.pharmacy) || ''} initialMonth={one(sp.month)} initialRegister={register} initialView={view === 'hsn' || view === 'rate' ? view : 'documents'} />
}
