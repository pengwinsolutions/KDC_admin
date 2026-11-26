import type { Metadata } from 'next'
import { NotFoundView } from '@/features/patient-portal/common'

export const metadata: Metadata = { title: { absolute: 'Page not found · My KDC+' } }

/** A missing page inside the patient portal: shown in the portal's frame, with the way back. */
export default function NotFound() {
  return <NotFoundView />
}
