'use client'
import { useRouteParams } from '@/lib/static-route'
import { ConsultCompleteScreen } from '@/features/patient-portal/consult/ConsultCompleteScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/appointments/[code]/complete')
  return <ConsultCompleteScreen code={code} />
}
