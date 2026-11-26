import type { Metadata } from 'next'
import { PurchaseOrderEditorScreen } from '@/features/kdc-store/PurchaseOrderEditor'

export const metadata: Metadata = { title: 'New purchase order' }

/** `?supplier=<code>` starts the draft with that supplier. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).supplier
  const supplier = (Array.isArray(raw) ? raw[0] : raw)?.slice(0, 30)
  return <PurchaseOrderEditorScreen supplier={supplier || undefined} />
}
