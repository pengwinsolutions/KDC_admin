import type { Metadata } from 'next'
import { PatientAppointmentDetailScreen } from '@/features/patient-portal/AppointmentDetailScreen'

export const metadata: Metadata = { title: 'Appointment' }

/** `?booked=1` right after booking: the success ticket first (a reload keeps it). */
export default async function Page({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ booked?: string | string[] }> }) {
  const [{ code }, { booked }] = await Promise.all([params, searchParams])
  return <PatientAppointmentDetailScreen key={`${code}-${booked ?? ''}`} code={code} booked={booked === '1'} />
}
