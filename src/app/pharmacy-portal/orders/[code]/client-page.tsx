'use client'
import { useRouteParams } from '@/lib/static-route'
import { PharmacyOrderDetailScreen } from '@/features/pharmacy-portal/OrderDetailScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy-portal/orders/[code]')
  return <PharmacyOrderDetailScreen code={code} />
}
