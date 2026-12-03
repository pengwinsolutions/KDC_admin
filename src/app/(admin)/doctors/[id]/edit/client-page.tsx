'use client'
import { useRouteParams } from '@/lib/static-route'
import { EditDoctorScreen } from '@/features/doctors/DoctorFormScreen'

export function ClientPage() {
  const { id } = useRouteParams('/doctors/[id]/edit')
  return <EditDoctorScreen id={id} />
}
