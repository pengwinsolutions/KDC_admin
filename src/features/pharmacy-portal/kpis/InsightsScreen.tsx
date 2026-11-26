'use client'
import { PageHeader } from '@/components/data/primitives'
import { NoAccess, useCan } from '../wave5-ui'
import { KpiBoard } from './KpiBoard'

/** Reports → Insights: the store's service, money and stock KPIs for a date range. */
export function PharmacyInsightsScreen() {
  const { ready, can } = useCan()
  if (ready && !can('dashboard.view')) return <><PageHeader title="Insights" /><NoAccess what="the store’s dashboard figures" /></>
  return (
    <>
      <PageHeader title="Insights" description="How the store is doing: fill and decline rates, speed, on-time delivery, returns, revenue and stock." />
      <KpiBoard />
    </>
  )
}
