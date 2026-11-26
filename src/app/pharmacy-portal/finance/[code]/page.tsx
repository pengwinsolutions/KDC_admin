import type { Metadata } from 'next'
import { PharmacySettlementDetailScreen } from '@/features/pharmacy-portal/finance/SettlementDetailScreen'

export const metadata: Metadata = { title: 'Settlement' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <PharmacySettlementDetailScreen code={decodeURIComponent(code)} />
}
