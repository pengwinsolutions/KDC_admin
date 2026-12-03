'use client'
import { useRouteParams } from '@/lib/static-route'
import { OrderPlacedScreen } from '@/features/patient-portal/pharmacy/OrderPlacedScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/pharmacy/placed/[code]')
  return <OrderPlacedScreen code={decodeURIComponent(code)} />
}
