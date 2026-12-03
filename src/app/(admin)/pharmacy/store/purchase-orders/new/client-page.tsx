'use client'
import { useSearchRecord } from '@/lib/static-route'
import { PurchaseOrderEditorScreen } from '@/features/kdc-store/PurchaseOrderEditor'

/** `?supplier=<code>` starts the draft with that supplier. */
export function ClientPage() {
  const raw = useSearchRecord().supplier
  const supplier = (Array.isArray(raw) ? raw[0] : raw)?.slice(0, 30)
  return <PurchaseOrderEditorScreen supplier={supplier || undefined} />
}
