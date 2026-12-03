'use client'
import { useRouteParams } from '@/lib/static-route'
import { DoctorDetailScreen } from '@/features/doctors/DoctorDetailScreen'

export function ClientPage() {
  const { id } = useRouteParams('/doctors/[id]')
  return <DoctorDetailScreen id={id} />
}
