'use client'
import { useRouteParams } from '@/lib/static-route'
import { PharmacyInventoryItemScreen } from '@/features/pharmacy-portal/InventoryItemScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy-portal/inventory/[code]')
  return <PharmacyInventoryItemScreen code={code} />
}
