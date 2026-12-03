'use client'
import { useRouteParams } from '@/lib/static-route'
import { PatientReportDetailScreen } from '@/features/patient-portal/ReportDetailScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/reports/[code]')
  return <PatientReportDetailScreen code={code} />
}
