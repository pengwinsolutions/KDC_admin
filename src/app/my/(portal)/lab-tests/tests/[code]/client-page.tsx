'use client'
import { useRouteParams } from '@/lib/static-route'
import { TestDetailScreen } from '@/features/patient-portal/labs/TestDetailScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/lab-tests/tests/[code]')
  return <TestDetailScreen code={code} />
}
