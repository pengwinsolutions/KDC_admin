'use client'
import { useRouteParams } from '@/lib/static-route'
import { PatientPrescriptionDetailScreen } from '@/features/patient-portal/PrescriptionDetailScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/prescriptions/[code]')
  return <PatientPrescriptionDetailScreen code={code} />
}
