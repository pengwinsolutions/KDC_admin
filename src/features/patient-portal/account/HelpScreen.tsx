'use client'
/**
 * Help & support (the app's Help screen and "Chat support"): search the FAQs, browse topics,
 * message KDC+ support (a ticket the team answers in the thread and by notification),
 * and follow your tickets.
 */
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BotMessageSquare, CalendarDays, ChevronDown, ChevronRight, LifeBuoy, Loader2, MessageSquare, Paperclip, Phone, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { api } from '@/lib/api/http'
import { errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'
import { listAppointments } from '@/services/portal/patient'
import { BOOKING_REF, DEFAULT_UPLOADS, acceptFor, createTicket, getArticle, getSupportContacts, getUploadRules, listArticles, listFaqTopics, listFaqs, listTickets, ticketCategories, uploadError, type Faq, type TicketRow } from '@/services/portal/patient-account'
import { Badge, EmptyState, PageHeader, Section, type Tone } from '../ui/premium'
import { ChoiceChips, Field, apptWhen, discardOk } from '../common'
import { serverErrors } from './forms'

/** Shown only until the server's own number (Settings → General, /config/public) arrives. */
export const SUPPORT_PHONE = '1800 000 5532'
const fetchContacts = () => getSupportContacts()
export const TICKET_TONE: Record<string, Tone> = { open: 'brand', in_progress: 'brand', waiting: 'caution', resolved: 'vital', closed: 'ink' }

const fetchUpcoming = () => listAppointments('upcoming')

export function HelpScreen() {
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('')
  const [contact, setContact] = useState<{ ref?: string } | null>(null)
  const topics = useResource(listFaqTopics)
  const fetchFaqs = useCallback(() => listFaqs({ topic: topic || undefined, q: query || undefined }), [topic, query])
  const faqs = useResource(fetchFaqs, `${topic}|${query}`)
  const upcoming = useResource(fetchUpcoming)
  const recent = [...(upcoming.data ?? [])].sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]
  const [ticketsKey, setTicketsKey] = useState(0)
  const phone = useResource(fetchContacts).data?.phone ?? SUPPORT_PHONE

  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 300)
    return () => clearTimeout(t)
  }, [text])

  return (
    <>
      <PageHeader title="Help & support" subtitle="Answers to common questions, or message our team." />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-300" />
            <Input aria-label="Describe your issue" value={text} onChange={(e) => setText(e.target.value)} placeholder="Describe your issue" className="h-12 rounded-card pl-12 text-body shadow-tile ring-0" />
          </div>

          <Link href="/my/assistant" className="flex items-center gap-3.5 rounded-card bg-white p-4 shadow-tile transition-all hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-brand-600">
            <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-brand-50 text-brand-600"><BotMessageSquare className="size-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-body font-semibold text-ink-900">Ask KDC+ Assistant</span>
              <span className="block text-caption text-ink-500">Instant answers about bookings, orders and payments, 24 × 7</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden />
          </Link>

          {recent ? (
            <Section title="Need help with something recent?">
              <div className="flex items-center gap-3 rounded-tile bg-brand-50/70 p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-white text-brand-600"><CalendarDays className="size-5" /></span>
                <Link href={`/my/appointments/${encodeURIComponent(recent.code)}`} className="group min-w-0 flex-1">
                  <span className="block truncate text-body-sm font-semibold text-ink-900 group-hover:text-brand-700">{recent.doctor?.name ?? 'Your appointment'} — {apptWhen(recent)}</span>
                  <span className="tnum block truncate text-caption text-ink-500">Booking {recent.code}</span>
                </Link>
                <Button variant="secondary" size="sm" onClick={() => setContact({ ref: recent.code })}>Get help</Button>
              </div>
            </Section>
          ) : null}

          <Section title="Browse topics">
            {topics.error ? (
              <p className="text-body-sm text-critical-700">{topics.error}</p>
            ) : !topics.data ? (
              <div className="flex flex-wrap gap-2">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="h-8 w-28 animate-pulse rounded-full bg-ink-50" />)}</div>
            ) : (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Topics">
                {[{ title: '', articles: 0 }, ...topics.data].map((t) => (
                  <button key={t.title || 'all'} type="button" aria-pressed={topic === t.title} onClick={() => setTopic(t.title)} className={cn('rounded-full px-3.5 py-1.5 text-body-sm font-semibold transition-colors', topic === t.title ? 'bg-ink-900 text-white' : 'bg-ink-50 text-ink-600 hover:bg-ink-100')}>
                    {t.title || 'All topics'}
                    {t.title ? <span className={cn('ml-1.5 text-caption', topic === t.title ? 'text-white/60' : 'text-ink-400')}>{t.articles}</span> : null}
                  </button>
                ))}
              </div>
            )}
          </Section>

          {query ? null : <Articles />}

          <Section title={query ? `Results for “${query}”` : 'Popular questions'} padded={false}>
            {faqs.error ? (
              <p className="px-6 pb-6 text-body-sm text-critical-700">{faqs.error}</p>
            ) : !faqs.data ? (
              <div className="space-y-3 px-6 pb-6">{[0, 1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-ink-50" />)}</div>
            ) : faqs.data.length === 0 ? (
              <div className="px-6 pb-8 text-center">
                <LifeBuoy className="mx-auto size-8 text-ink-200" />
                <p className="mt-2 font-display text-body font-bold text-ink-800">No articles found</p>
                <p className="text-body-sm text-ink-500">Our team can help — message or call below.</p>
                <Button className="mt-4 shadow-cta" onClick={() => setContact({})}><MessageSquare />Message support</Button>
              </div>
            ) : (
              <ul className="divide-y divide-ink-50 border-t border-ink-50">
                {faqs.data.map((q) => <FaqItem key={q.id} q={q} />)}
              </ul>
            )}
          </Section>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-20">
          <section className="rounded-card bg-gradient-to-br from-brand-800 to-brand-600 p-5 text-white shadow-lift">
            <LifeBuoy className="size-7 text-white/80" />
            <p className="mt-3 font-display text-title-sm font-bold">Still need help?</p>
            <p className="mt-1 text-body-sm text-white/75">Our team replies to your message by notification.</p>
            <div className="mt-4 grid gap-2">
              <Button variant="gold" size="lg" className="shadow-cta" onClick={() => setContact({})}><MessageSquare />Message KDC+ support</Button>
              <Button asChild variant="secondary" size="lg" className="bg-white/10 text-white ring-white/25 hover:bg-white/20">
                <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}><Phone />Call {phone}</a>
              </Button>
            </div>
          </section>
          <MyTickets key={ticketsKey} />
        </aside>
      </div>
      <TicketDialog
        open={contact !== null}
        draft={text}
        bookingRef={contact?.ref}
        onClose={() => setContact(null)}
        onSent={() => {
          setContact(null)
          setTicketsKey((k) => k + 1)
        }}
      />
    </>
  )
}

/** What an admin publishes under Content; none, or a failed load, shows nothing. */
function Articles() {
  const list = useResource(listArticles).data ?? []
  const [slug, setSlug] = useState<string | null>(null)
  if (!list.length) return null
  return (
    <Section title="Articles" padded={false}>
      <ul className="divide-y divide-ink-50 border-t border-ink-50">
        {list.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => setSlug(a.slug)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-ink-50/60 sm:px-6">
              <span className="min-w-0 flex-1">
                <span className="block text-body-sm font-semibold text-ink-900">{a.title}</span>
                <span className="block text-caption text-ink-500">{a.summary ?? `${a.readMinutes} min read`}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={slug !== null} onOpenChange={(o) => !o && setSlug(null)}>
        <DialogContent title={list.find((a) => a.slug === slug)?.title ?? 'Article'}>{slug ? <ArticleBody slug={slug} /> : null}</DialogContent>
      </Dialog>
    </Section>
  )
}

function ArticleBody({ slug }: { slug: string }) {
  const fetchOne = useCallback(() => getArticle(slug), [slug])
  const a = useResource(fetchOne, slug)
  return <DialogBody className="pb-5 text-body-sm whitespace-pre-line text-ink-600">{a.data?.body ?? a.error ?? 'Loading…'}</DialogBody>
}

function FaqItem({ q }: { q: Faq }) {
  return (
    <li>
      <details className="group px-5 sm:px-6">
        <summary className="flex cursor-pointer list-none items-center gap-3 py-4 text-body-sm font-semibold text-ink-800 marker:hidden hover:text-brand-700 [&::-webkit-details-marker]:hidden">
          <span className="flex-1">{q.question}</span>
          <ChevronDown className="size-4 shrink-0 text-ink-300 transition-transform group-open:rotate-180" />
        </summary>
        <p className="pb-4 text-body-sm leading-relaxed text-ink-600">{q.answer}</p>
      </details>
    </li>
  )
}

const fetchTickets = () => listTickets()

function MyTickets() {
  const tickets = useResource(fetchTickets)
  return (
    <Section title="Your tickets" padded={false}>
      {tickets.error ? (
        <p className="px-5 pb-5 text-body-sm text-critical-700">{tickets.error}</p>
      ) : !tickets.data ? (
        <div className="space-y-2 px-5 pb-5">{[0, 1].map((i) => <div key={i} className="h-12 animate-pulse rounded bg-ink-50" />)}</div>
      ) : tickets.data.rows.length === 0 ? (
        <p className="px-5 pb-5 text-body-sm text-ink-500">No tickets yet. Messages you send to support show here with their replies.</p>
      ) : (
        <ul className="divide-y divide-ink-50 border-t border-ink-50">
          {tickets.data.rows.map((t: TicketRow) => (
            <li key={t.id}>
              <Link href={`/my/help/tickets/${encodeURIComponent(t.id)}`} className="block px-5 py-3 hover:bg-ink-50/60">
                <span className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 truncate text-body-sm font-semibold text-ink-900">{t.subject}</span>
                  <Badge tone={TICKET_TONE[t.status] ?? 'ink'}>{t.statusText}</Badge>
                </span>
                <span className="tnum mt-0.5 block text-caption text-ink-400">{t.id} · {t.category} · Updated {date(t.updated)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

/* ================================================================ attachments */

/** Up to 5 files for a ticket (screenshots, receipts): uploaded as they're picked. */
export function useAttachments() {
  const [files, setFiles] = useState<{ id: number; name: string }[]>([])
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  // The server's own rules (types, size), checked before uploading anything.
  const rules = useResource(getUploadRules).data ?? DEFAULT_UPLOADS
  const pick = async (f: File | undefined) => {
    if (!f) return
    if (files.length >= 5) return toast.error('Up to 5 files')
    const wrong = uploadError(f, rules)
    if (wrong) {
      if (input.current) input.current.value = ''
      return toast.error(wrong)
    }
    setBusy(true)
    try {
      const up = await api.upload(f, 'ticket_attachment')
      setFiles((x) => [...x, { id: up.id, name: f.name }])
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  const ui = (
    <div className="flex flex-wrap items-center gap-2">
      {files.map((f) => (
        <span key={f.id} className="inline-flex max-w-56 items-center gap-1 rounded-full bg-ink-50 py-1 pr-1 pl-2.5 text-caption text-ink-700">
          <Paperclip className="size-3" />
          <span className="truncate">{f.name}</span>
          <button type="button" className="grid size-5 place-items-center rounded-full hover:bg-white" aria-label={`Remove ${f.name}`} onClick={() => setFiles((x) => x.filter((y) => y.id !== f.id))}>
            <X className="size-3" />
          </button>
        </span>
      ))}
      <Button variant="ghost" size="sm" onClick={() => input.current?.click()} disabled={busy || files.length >= 5}>
        {busy ? <Loader2 className="animate-spin" /> : <Paperclip />}
        Attach a file
      </Button>
      <input ref={input} type="file" accept={acceptFor(rules)} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void pick(e.target.files?.[0])} />
    </div>
  )
  return { ids: files.map((f) => f.id), busy, ui, reset: () => setFiles([]) }
}

/* ================================================================ new ticket */

export function TicketDialog({ open, draft, bookingRef, onClose, onSent }: { open: boolean; draft: string; bookingRef?: string; onClose: () => void; onSent: (id: string) => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      {open ? <TicketBody draft={draft} bookingRef={bookingRef} onClose={onClose} onSent={onSent} /> : null}
    </Dialog>
  )
}

const fetchCategories = () => ticketCategories()

function TicketBody({ draft, bookingRef, onClose, onSent }: { draft: string; bookingRef?: string; onClose: () => void; onSent: (id: string) => void }) {
  const categories = useResource(fetchCategories)
  const [category, setCategory] = useState(bookingRef?.startsWith('KDC-AP') ? 'Appointments' : 'Other')
  const [message, setMessage] = useState(draft)
  const [ref, setRef] = useState(bookingRef ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const att = useAttachments()
  const dirty = message.trim() !== draft.trim() || att.ids.length > 0

  const send = async () => {
    const description = message.trim()
    if (description.length < 10) return setError('Tell us a little more (at least 10 characters)')
    const r = ref.trim().toUpperCase()
    if (r && !BOOKING_REF.test(r)) return setError('Check the reference (like KDC-AP-1234ABCD or KDC-RX-2026-1234ABCD)')
    setBusy(true)
    setError(null)
    try {
      const subject = description.length > 80 ? `${description.slice(0, 77).trimEnd()}…` : description
      const t = await createTicket({ subject: subject.length < 4 ? `${category}: ${subject}` : subject, category, description, bookingRef: r || undefined, attachments: att.ids.length ? att.ids : undefined })
      toast.success('Message sent to KDC+ support', { description: `Ticket ${t.id}` })
      onSent(t.id)
    } catch (e) {
      setError(serverErrors(e).bookingRef ?? errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <DialogContent
      title="Message KDC+ support"
      description="Our team replies here and by notification."
      onEscapeKeyDown={(e) => (busy || !discardOk(dirty)) && e.preventDefault()}
      onPointerDownOutside={(e) => (busy || !discardOk(dirty)) && e.preventDefault()}
    >
      <DialogBody className="space-y-4 pb-3">
        <Field id="tk-topic" label="Topic">
          {categories.data ? <ChoiceChips label="Topic" options={categories.data.map((c) => ({ value: c, label: c }))} value={category} onChange={(c) => c && setCategory(c)} /> : <div className="h-9 animate-pulse rounded bg-ink-50" />}
        </Field>
        <Field id="tk-msg" label="How can we help?" required>
          <Textarea id="tk-msg" className="min-h-32" value={message} onChange={(e) => setMessage(e.target.value.slice(0, 4000))} placeholder="Describe the problem, with any booking or order number" autoFocus />
        </Field>
        <Field id="tk-ref" label="Booking, order or prescription number" hint="Optional, e.g. KDC-AP-22FUNNDC or KDC-RX-2026-7Q2M9XKD">
          <Input id="tk-ref" className="tnum h-10 uppercase" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="KDC-…" />
        </Field>
        {att.ui}
        {error ? <p className="text-caption text-critical-700" role="alert">{error}</p> : null}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={() => discardOk(dirty) && onClose()} disabled={busy}>Cancel</Button>
        <Button className="shadow-cta" onClick={() => void send()} disabled={busy || att.busy}>
          {busy ? <Loader2 className="animate-spin" /> : <MessageSquare />}
          Send message
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}

export function TicketsEmpty() {
  return <EmptyState icon={<LifeBuoy />} title="Ticket not found" body="It may have been closed. Open a new one from Help & support." action={<Button asChild><Link href="/my/help">Help & support</Link></Button>} />
}
