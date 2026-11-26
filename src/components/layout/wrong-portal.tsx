'use client'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { LOGIN, PORTAL_HOME, PORTAL_NAME, loginUrl, type PortalKind } from '@/lib/portal'
import { kindOf, type Session } from '@/store/session.store'

const FOR: Record<PortalKind, { title: string; account: string }> = {
  admin: { title: 'This page is for the KDC+ team', account: 'a KDC+ team account' },
  pharmacy: { title: 'This page is for pharmacy partners', account: 'a pharmacy partner account' },
  patient: { title: 'This page is for patients', account: 'your patient account' },
}

/**
 * A page of one portal opened with another portal's session: said plainly, with
 * a way to sign in with the right account. The other portal's shell is never shown.
 */
export function WrongPortal({ portal, session }: { portal: PortalKind; session: Session }) {
  const pathname = usePathname()
  const theirs = kindOf(session)
  return (
    <main className="grid min-h-dvh place-items-center p-4 text-center" role="alert">
      <div className="max-w-sm">
        <Image src="/brand/kdc-wordmark.png" alt="KDC+" width={96} height={28} style={{ width: 96, height: 'auto' }} className="mx-auto" />
        <h1 className="mt-6 font-display text-title-lg text-ink-900">{FOR[portal].title}</h1>
        <p className="mt-2 text-body-sm text-ink-500">
          You’re signed in to the {PORTAL_NAME[theirs]} as {session.name}. To open this page, sign in with {FOR[portal].account}.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {/* Full page loads: each portal starts with its own session. */}
          <Button asChild>
            <a href={loginUrl(portal, pathname) || LOGIN[portal]}>Sign in with {FOR[portal].account}</a>
          </Button>
          <Button asChild variant="secondary">
            <a href={PORTAL_HOME[theirs]}>Back to the {PORTAL_NAME[theirs]}</a>
          </Button>
        </div>
      </div>
    </main>
  )
}
