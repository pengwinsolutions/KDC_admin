'use client'
import { useRouteParams } from '@/lib/static-route'
import { PatientOrderDetailScreen } from '@/features/patient-portal/OrderDetailScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/orders/[code]')
  return <PatientOrderDetailScreen code={code} />
}
