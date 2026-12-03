'use client'
import { useRouteParams } from '@/lib/static-route'
import { PurchaseOrderScreen } from '@/features/kdc-store/PurchaseOrderScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy-portal/purchase-orders/[code]')
  return <PurchaseOrderScreen code={code} />
}
