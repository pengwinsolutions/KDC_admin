import type { Metadata } from 'next'
import { PharmacyPortalShell } from '@/features/pharmacy-portal/PharmacyPortalShell'

export const metadata: Metadata = { title: { default: 'KDC+ Pharmacy', template: '%s · KDC+ Pharmacy' } }

export default function PharmacyPortalLayout({ children }: { children: React.ReactNode }) {
  return <PharmacyPortalShell>{children}</PharmacyPortalShell>
}
