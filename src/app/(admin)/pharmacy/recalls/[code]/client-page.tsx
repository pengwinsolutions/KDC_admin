'use client'
import { useRouteParams } from '@/lib/static-route'
import { RecallScreen } from '@/features/recalls/RecallScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy/recalls/[code]')
  return <RecallScreen code={code} />
}
