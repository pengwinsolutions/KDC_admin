'use client'
import { useSearchRecord } from '@/lib/static-route'
import { PharmacyExpiryReportScreen } from '@/features/pharmacy-portal/ExpiryReportScreen'
import type { ExpiryTier } from '@/services/portal/inventory'

const TIERS: ExpiryTier[] = ['expired', '30', '90', 'later']

export function ClientPage() {
  const raw = useSearchRecord().tier
  const tier = (Array.isArray(raw) ? raw[0] : raw) as ExpiryTier | undefined
  return <PharmacyExpiryReportScreen initialTier={tier && TIERS.includes(tier) ? tier : undefined} />
}
