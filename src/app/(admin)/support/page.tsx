import type { Metadata } from 'next'
import { SupportScreen } from '@/features/support/SupportScreen'

export const metadata: Metadata = { title: 'Support tickets' }

export default function Page() {
  return <SupportScreen />
}
