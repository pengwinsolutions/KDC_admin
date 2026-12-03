'use client'
import { useRouteParams } from '@/lib/static-route'
import { RescheduleScreen } from '@/features/patient-portal/consult/RescheduleScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/appointments/[code]/reschedule')
  return <RescheduleScreen code={code} />
}
