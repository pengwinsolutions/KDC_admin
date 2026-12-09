'use client'
import { useRouteParams } from '@/lib/static-route'
import { PrescriptionDetailScreen } from '@/features/pharmacy-portal/prescriptions/PrescriptionDetailScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy-portal/prescriptions/[code]')
  return <PrescriptionDetailScreen code={decodeURIComponent(code)} />
}
