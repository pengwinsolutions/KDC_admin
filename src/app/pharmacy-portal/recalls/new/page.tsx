import type { Metadata } from 'next'
import { RecallFormScreen } from '@/features/pharmacy-portal/recalls/RecallFormScreen'

export const metadata: Metadata = { title: 'New recall' }

export default function Page() {
  return <RecallFormScreen />
}
