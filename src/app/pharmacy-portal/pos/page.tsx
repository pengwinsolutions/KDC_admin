import type { Metadata } from 'next'
import { PosScreen } from '@/features/pharmacy-portal/pos/PosScreen'

export const metadata: Metadata = { title: 'Counter billing' }

export default function Page() {
  return <PosScreen />
}
