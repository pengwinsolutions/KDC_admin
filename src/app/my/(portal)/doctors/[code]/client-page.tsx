'use client'
import { useRouteParams } from '@/lib/static-route'
import { DoctorProfileScreen } from '@/features/patient-portal/consult/DoctorProfileScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/doctors/[code]')
  return <DoctorProfileScreen code={code} />
}
