import type { Metadata } from 'next'
import { SettlementDetailScreen } from '@/features/pharmacy-finance/SettlementDetailScreen'

export const metadata: Metadata = { title: 'Pharmacy settlement' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <SettlementDetailScreen code={decodeURIComponent(code)} />
}
