'use client'
import { useRouteParams } from '@/lib/static-route'
import { ReturnRequestScreen } from '@/features/patient-portal/pharmacy/ReturnRequestScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/orders/[code]/return')
  return <ReturnRequestScreen code={code} />
}
