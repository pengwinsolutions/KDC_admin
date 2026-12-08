'use client'
import { RouteError } from '@/components/layout/route-error'

/** A Partner portal page that fails while rendering: the portal's frame stays, with a retry. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} home="/pharmacy-portal" homeLabel="Portal home" />
}
