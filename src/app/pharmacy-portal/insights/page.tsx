import type { Metadata } from 'next'
import { PharmacyInsightsScreen } from '@/features/pharmacy-portal/kpis/InsightsScreen'

export const metadata: Metadata = { title: 'Insights' }

export default function Page() {
  return <PharmacyInsightsScreen />
}
