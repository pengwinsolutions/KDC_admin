import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { LegalScreen } from '@/features/patient-portal/account/LegalScreen'

export const metadata: Metadata = { title: { absolute: 'Legal · KDC+' } }

/** Terms, privacy and refund policy, readable without signing in (linked from the sign-in page and the website). */
export default async function PublicLegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-ink-100 bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4">
          <Link href="/login" aria-label="KDC+ sign in">
            <Image src="/brand/kdc-wordmark.png" alt="KDC+" width={96} height={27} style={{ width: 96, height: 'auto' }} priority />
          </Link>
          <Link href="/login" className="text-body-sm font-medium text-brand-700 hover:underline">Sign in</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">
        <LegalScreen slug={slug} back={{ href: '/login', label: 'Sign in' }} />
      </main>
    </div>
  )
}
