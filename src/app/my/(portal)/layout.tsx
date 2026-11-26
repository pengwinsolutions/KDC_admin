import type { Metadata } from 'next'
import { PatientPortalShell } from '@/features/patient-portal/PatientPortalShell'
import { ProfileGate, SkipLink } from '@/features/patient-portal/common'

export const metadata: Metadata = { title: { default: 'My KDC+', template: '%s · My KDC+' } }

/** Every patient page, inside the portal frame; profile setup comes first, as in the app. */
export default function PatientPortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SkipLink />
      <PatientPortalShell>
        <ProfileGate>{children}</ProfileGate>
      </PatientPortalShell>
    </>
  )
}
