'use client'
import { useRouteParams } from '@/lib/static-route'
import { PharmacyReturnDetailScreen } from '@/features/pharmacy-portal/returns/ReturnDetailScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy-portal/returns/[code]')
  return <PharmacyReturnDetailScreen code={decodeURIComponent(code)} />
}
