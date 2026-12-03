'use client'
import { useRouteParams } from '@/lib/static-route'
import { ConsultRoomScreen } from '@/features/patient-portal/consult/ConsultRoomScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/appointments/[code]/call')
  return <ConsultRoomScreen code={code} />
}
