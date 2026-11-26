import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

export const metadata: Metadata = { title: { absolute: 'Page not found · My KDC+' } }

/** Any /my/… address no page matches: the portal's own "not found" (../not-found.tsx), inside its frame. */
export default function Missing() {
  notFound()
}
