'use client'
import Image from 'next/image'
import type { ReactNode } from 'react'
import { Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PortalKind } from '@/lib/portal'

const ASIDE: Record<PortalKind, { eyebrow: string; title: string; body: string }> = {
  admin: { eyebrow: 'KDC+ sign-in', title: 'One sign-in for the team, partners and patients.', body: 'The team lands in the Admin console with the access they’ve been given; pharmacy owners and staff in their own Partner portal; patients in My KDC+. No one can open another’s side.' },
  pharmacy: { eyebrow: 'KDC+ Partner portal', title: 'Your pharmacy on KDC+.', body: 'Manage your orders, stock and staff. Prescriptions to verify, deliveries to send, batches to receive, all in one place.' },
  patient: { eyebrow: 'My KDC+', title: 'Your health records, in one place.', body: 'Appointments, prescriptions, reports, orders and invoices from the KDC+ app.' },
}

/** The label above each portal's heading: the same visual system, its own accent. */
export const ACCENT: Record<PortalKind, string> = { admin: 'text-brand-700', pharmacy: 'text-vital-700', patient: 'text-brand-700' }

/** The two-column frame of every sign-in, forgot-password and invitation page; the right side names the portal. */
export function AuthFrame({ portal, children, footer }: { portal: PortalKind; children: ReactNode; footer?: ReactNode }) {
  const aside = ASIDE[portal]
  return (
    <main className="grid min-h-dvh grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-sm">
          <Image src="/brand/kdc-wordmark.png" alt="KDC+" width={112} height={32} style={{ width: 112, height: 'auto' }} priority />
          <p className={cn('mt-6 text-caption font-semibold tracking-wide uppercase', ACCENT[portal])}>{aside.eyebrow}</p>
          {children}
          {footer ? <div className="mt-8 border-t border-ink-50 pt-4 text-caption text-ink-500">{footer}</div> : null}
        </div>
      </section>
      <aside className={cn('relative hidden items-end overflow-hidden p-12 lg:flex', portal === 'pharmacy' ? 'bg-ink-900' : 'bg-brand-950')}>
        <svg aria-hidden viewBox="0 0 800 300" preserveAspectRatio="none" className={cn('absolute inset-x-0 top-1/3 h-48 w-full', portal === 'pharmacy' ? 'text-vital-500/50' : 'text-brand-500/50')}>
          <polyline fill="none" stroke="currentColor" strokeWidth="2" points="0,150 240,150 270,110 300,190 330,40 360,250 390,150 430,130 460,150 800,150" />
        </svg>
        <div className="relative max-w-md">
          <p className={cn('text-caption font-semibold tracking-wide uppercase', portal === 'pharmacy' ? 'text-vital-300' : 'text-brand-300')}>{aside.eyebrow}</p>
          <p className="mt-2 font-display text-title-xl text-white">{aside.title}</p>
          <p className={cn('mt-3 text-body', portal === 'pharmacy' ? 'text-ink-200' : 'text-brand-200')}>{aside.body}</p>
        </div>
      </aside>
    </main>
  )
}

export function FormError({ text }: { text?: string | null }) {
  return text ? (
    <p role="alert" className="mt-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">
      {text}
    </p>
  ) : null
}

export function Notice({ children }: { children: ReactNode }) {
  return <p className="mt-4 rounded-chip bg-brand-50 px-3 py-2 text-caption text-brand-800" role="status">{children}</p>
}

export function DemoOnlyNotice({ what }: { what: string }) {
  return (
    <p className="mt-6 flex items-start gap-2 rounded-chip bg-brand-50 px-3 py-2 text-caption text-brand-800" role="note">
      <Info className="mt-px size-3.5 shrink-0" aria-hidden />
      The {what} needs the KDC+ server. This is the demo environment, where only the KDC+ team sign-in works.
    </p>
  )
}
