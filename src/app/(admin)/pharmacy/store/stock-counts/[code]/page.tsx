import type { Metadata } from 'next'
import { StockCountScreen } from '@/features/pharmacy-portal/stock-counts/StockCountScreen'

export const metadata: Metadata = { title: 'Stock count' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <StockCountScreen code={code} />
}
