import type { Metadata } from 'next'
import { TestDetailScreen } from '@/features/patient-portal/labs/TestDetailScreen'

export const metadata: Metadata = { title: 'Test details' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <TestDetailScreen code={code} />
}
