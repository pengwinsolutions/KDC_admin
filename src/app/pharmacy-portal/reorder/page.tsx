import type { Metadata } from 'next'
import { ReorderScreen } from '@/features/kdc-store/ReorderScreen'

export const metadata: Metadata = { title: 'Reorder suggestions' }

export default function Page() {
  return <ReorderScreen />
}
