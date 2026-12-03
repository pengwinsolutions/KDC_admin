'use client'
import { useRouteParams } from '@/lib/static-route'
import { EditPatientScreen } from '@/features/patients/PatientFormScreen'

export function ClientPage() {
  const { id } = useRouteParams('/patients/[id]/edit')
  return <EditPatientScreen id={id} />
}
