'use client'
import { useRouteParams } from '@/lib/static-route'
import { RecallScreen } from '@/features/pharmacy-portal/recalls/RecallScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy-portal/recalls/[code]')
  return <RecallScreen code={code} />
}
