'use client'
import { useRouteParams } from '@/lib/static-route'
import { StockCountScreen } from '@/features/pharmacy-portal/stock-counts/StockCountScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy-portal/stock-counts/[code]')
  return <StockCountScreen code={code} />
}
