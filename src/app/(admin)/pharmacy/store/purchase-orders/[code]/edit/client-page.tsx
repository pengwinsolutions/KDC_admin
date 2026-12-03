'use client'
import { useRouteParams } from '@/lib/static-route'
import { PurchaseOrderEditorScreen } from '@/features/kdc-store/PurchaseOrderEditor'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy/store/purchase-orders/[code]/edit')
  return <PurchaseOrderEditorScreen code={code} />
}
