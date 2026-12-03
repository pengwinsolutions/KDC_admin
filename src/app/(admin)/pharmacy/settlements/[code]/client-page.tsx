'use client'
import { useRouteParams } from '@/lib/static-route'
import { SettlementDetailScreen } from '@/features/pharmacy-finance/SettlementDetailScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy/settlements/[code]')
  return <SettlementDetailScreen code={decodeURIComponent(code)} />
}
