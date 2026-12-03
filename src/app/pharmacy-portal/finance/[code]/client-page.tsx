'use client'
import { useRouteParams } from '@/lib/static-route'
import { PharmacySettlementDetailScreen } from '@/features/pharmacy-portal/finance/SettlementDetailScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy-portal/finance/[code]')
  return <PharmacySettlementDetailScreen code={decodeURIComponent(code)} />
}
