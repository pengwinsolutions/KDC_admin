'use client'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { useSessionHydrated } from '@/hooks/useHydrated'
import { useSessionStore } from '@/store/session.store'
import { Skeleton } from '@/components/ui/skeleton'
import { GlobalOverlays } from './overlays'
import { Sidebar } from './sidebar'
import { Topbar } from './topbar'

export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const hydrated = useSessionHydrated()
  const session = useSessionStore((s) => s.session)

  useEffect(() => {
    if (hydrated && !session) router.replace(`/login?next=${encodeURIComponent(pathname)}`)
  }, [hydrated, session, router, pathname])

  if (!hydrated || !session) {
    return (
      <div className="grid h-dvh place-items-center" aria-busy>
        <Skeleton className="h-3 w-40" />
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-3 sm:p-4 lg:p-6">{children}</main>
      </div>
      <GlobalOverlays />
    </div>
  )
}
