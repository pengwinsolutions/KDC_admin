'use client'
/** Terms, privacy and refund policy: the published pages operations keep in Admin → Content. */
import Link from 'next/link'
import { useCallback } from 'react'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'
import { LEGAL, getPage } from '@/services/portal/patient-account'
import { useSessionStore } from '@/store/session.store'
import { CardSkeleton, EmptyState, PageHeader, Section } from '../ui/premium'
import { NotFoundView } from '../common'

/** `back` overrides the way back (the public /legal pages link to sign-in). */
export function LegalScreen({ slug, back: backOverride }: { slug: string; back?: { href: string; label: string } }) {
  const fetchPage = useCallback(() => getPage(slug), [slug])
  const page = useResource(fetchPage, slug)
  const p = page.data
  // Read during profile setup too (the consent links here): the way back is the setup.
  const settingUp = useSessionStore((s) => s.session?.kind === 'patient' && s.session.profileCompleted === false)
  const back = backOverride ?? (settingUp ? { href: '/my/welcome', label: 'Profile setup' } : { href: '/my/profile?tab=settings', label: 'Settings' })
  if (page.errorStatus === 404) return <NotFoundView title="Page not found" body="This policy isn’t published. The others are listed in Settings." back={back} />
  return (
    <>
      <PageHeader back={back} title={p?.title ?? LEGAL.find((l) => l.slug === slug)?.label ?? 'Legal'} subtitle={p ? `Last updated ${date(p.updated)}` : undefined} />
      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start">
        <nav aria-label="Legal pages" className="flex gap-2 overflow-x-auto lg:flex-col">
          {LEGAL.map((l) => (
            <Link key={l.slug} href={`/my/legal/${l.slug}`} aria-current={l.slug === slug ? 'page' : undefined} className={cn('flex shrink-0 items-center gap-2 rounded-tile px-3 py-2 text-body-sm font-medium', l.slug === slug ? 'bg-white text-brand-700 shadow-tile' : 'text-ink-600 hover:bg-white/60')}>
              <FileText className="size-4" />
              {l.label}
            </Link>
          ))}
        </nav>
        {page.error ? (
          <EmptyState icon={<FileText />} title="This page isn’t available" body={page.error} action={<Button onClick={page.reload}>Try again</Button>} />
        ) : !p ? (
          <CardSkeleton rows={8} />
        ) : (
          <Section>
            <article className="max-w-3xl space-y-6">
              {p.sections.map((s, i) => (
                <section key={i}>
                  {s.heading ? <h2 className="font-display text-title-sm font-bold text-ink-900">{s.heading}</h2> : null}
                  <p className="mt-1.5 text-body-sm leading-relaxed whitespace-pre-line text-ink-600">{s.body}</p>
                </section>
              ))}
            </article>
          </Section>
        )}
      </div>
    </>
  )
}
