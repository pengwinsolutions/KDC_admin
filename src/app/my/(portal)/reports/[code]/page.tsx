import type { Metadata } from 'next'
import { PatientReportDetailScreen } from '@/features/patient-portal/ReportDetailScreen'

export const metadata: Metadata = { title: 'Lab report' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <PatientReportDetailScreen code={code} />
}
