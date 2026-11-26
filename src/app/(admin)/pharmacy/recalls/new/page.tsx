import type { Metadata } from 'next'
import { RecallFormScreen } from '@/features/recalls/RecallFormScreen'

export const metadata: Metadata = { title: 'Issue recall' }

export default function Page() {
  return <RecallFormScreen />
}
