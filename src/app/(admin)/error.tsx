'use client'
import { RouteError } from '@/components/layout/route-error'

/** An admin page that fails while rendering: the admin frame stays, with a retry. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} home="/" homeLabel="Dashboard" />
}
