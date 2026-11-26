import type { Metadata } from 'next'
import { PatientOverviewScreen } from '@/features/patient-portal/OverviewScreen'

// The portal's title template applies to child segments only, not to this page beside the layout.
export const metadata: Metadata = { title: { absolute: 'Overview · My KDC+' } }

export default function Page() {
  return <PatientOverviewScreen />
}
