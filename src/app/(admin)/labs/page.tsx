import type { Metadata } from 'next'
import { LabsScreen } from '@/features/labs/LabsScreen'

export const metadata: Metadata = { title: 'Labs' }

export default function Page() {
  return <LabsScreen />
}
