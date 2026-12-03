'use client'
import { useRouteParams, useSearchRecord } from '@/lib/static-route'
import { PatientAppointmentDetailScreen } from '@/features/patient-portal/AppointmentDetailScreen'

/** `?booked=1` right after booking: the success ticket first (a reload keeps it). */
export function ClientPage() {
  const [{ code }, { booked }] = [useRouteParams('/my/appointments/[code]'), useSearchRecord()]
  return <PatientAppointmentDetailScreen key={`${code}-${booked ?? ''}`} code={code} booked={booked === '1'} />
}
