import { redirect } from 'next/navigation'

/** KDC+ Plus moved to /my/subscription; old links (and their ?view=…) still land there. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(await searchParams)) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) q.append(k, x)
  const qs = q.toString()
  redirect(`/my/subscription${qs ? `?${qs}` : ''}`)
}
