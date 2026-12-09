import type { Metadata } from 'next'
import { StockImportScreen } from '@/features/pharmacy-portal/stock-import/StockImportScreen'

export const metadata: Metadata = { title: 'Import stock' }

export default function Page() {
  return <StockImportScreen />
}
