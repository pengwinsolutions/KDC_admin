import type { Metadata } from 'next'
import { NotFoundView } from '@/features/patient-portal/common'
import { shellParams } from '@/lib/static-params'

export const metadata: Metadata = { title: { absolute: 'Page not found · My KDC+' } }

// Static export: one shell; the server answers any unknown /my/… address with it (status 404).
export const generateStaticParams = () => shellParams('missing')().map((p) => ({ missing: [p.missing] }))

/** Any /my/… address no page matches: the portal's own "not found", inside its frame. */
export default function Missing() {
  return <NotFoundView />
}
