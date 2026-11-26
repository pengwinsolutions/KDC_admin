import type { Metadata } from 'next'
import { LIVE } from '@/lib/api/config'
import { PartnersScreen } from '@/features/labs/PartnersScreen'
import { NeedsServer } from '@/features/labs/shared'

export const metadata: Metadata = { title: 'Partner labs' }

export default function Page() {
  return LIVE ? <PartnersScreen /> : <NeedsServer what="Partner lab set-up" />
}
