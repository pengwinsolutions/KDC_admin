'use client'
/** One support ticket: its thread (KDC+ Support's replies and yours), reply, and mark it resolved. */
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { CheckCircle2, Loader2, Paperclip, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { getTicket, replyTicket, resolveTicket, ticketAttachment, type TicketDetail } from '@/services/portal/patient-account'
import { Avatar, Badge, CardSkeleton, PageHeader, Section } from '../ui/premium'
import { ConfirmDialog, NotFoundView, codeHref, download, useUnsavedGuard } from '../common'
import { TICKET_TONE, TicketsEmpty, useAttachments } from './HelpScreen'

export function TicketScreen({ code }: { code: string }) {
  const fetchOne = useCallback(() => getTicket(code), [code])
  const res = useResource(fetchOne, code)
  const [local, setLocal] = useState<TicketDetail | null>(null)
  const t = local ?? res.data
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [resolving, setResolving] = useState(false)
  const att = useAttachments()
  useUnsavedGuard(text.trim().length > 0)

  if (res.error && !t) {
    if (res.errorStatus === 404) return <NotFoundView title="Ticket not found" body="It may belong to another account, or the link is incomplete. Open a new one from Help & support." back={{ href: '/my/help', label: 'Help & support' }} />
    return /not found/i.test(res.error) ? <TicketsEmpty /> : (
      <Section><p className="text-body-sm text-critical-700" role="alert">{res.error}</p><Button className="mt-3" variant="secondary" onClick={res.reload}>Try again</Button></Section>
    )
  }
  if (!t) return <CardSkeleton rows={6} />
  const closed = t.status === 'closed'
  const open = ['open', 'in_progress', 'waiting'].includes(t.status)
  const refHref = codeHref(t.bookingRef)

  const send = async () => {
    const body = text.trim()
    if (!body) return
    setBusy(true)
    try {
      setLocal(await replyTicket(t.id, body, att.ids.length ? att.ids : undefined))
      setText('')
      att.reset()
      toast.success('Reply sent')
    } catch (e) {
      toast.error(errorText(e))
      if (e instanceof ApiError && e.status === 409) res.reload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        back={{ href: '/my/help', label: 'Help & support' }}
        title={t.subject}
        badge={<Badge tone={TICKET_TONE[t.status] ?? 'ink'} dot>{t.statusText}</Badge>}
        subtitle={<span className="tnum">{t.id} · {t.category} · Opened {dateTime(t.created)}</span>}
        actions={open ? <Button variant="secondary" onClick={() => setResolving(true)}><CheckCircle2 />Mark as resolved</Button> : null}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <Section>
          <ol className="space-y-4" aria-label="Conversation">
            {t.thread.map((m) => {
              const mine = m.from === 'requester'
              return (
                <li key={m.id} className={cn('flex gap-3', mine && 'flex-row-reverse')}>
                  <Avatar name={mine ? m.name : 'KDC Support'} size={36} />
                  <div className={cn('max-w-[80%] rounded-card px-4 py-3', mine ? 'rounded-tr-md bg-brand-600 text-white' : 'rounded-tl-md bg-ink-50 text-ink-800')}>
                    <p className={cn('text-caption font-semibold', mine ? 'text-white/80' : 'text-ink-500')}>{mine ? 'You' : 'KDC+ Support'}</p>
                    <p className="mt-0.5 text-body-sm whitespace-pre-wrap">{m.text}</p>
                    {m.attachments.length ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.attachments.map((f, i) => (
                          <button key={f} type="button" onClick={() => void download(() => ticketAttachment(t.id, f), `attachment-${i + 1}`)} className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-medium', mine ? 'bg-white/15 hover:bg-white/25' : 'bg-white hover:bg-ink-100')}>
                            <Paperclip className="size-3" />Attachment {i + 1}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <p className={cn('tnum mt-1.5 text-micro', mine ? 'text-white/60' : 'text-ink-400')}>{dateTime(m.at)}</p>
                  </div>
                </li>
              )
            })}
          </ol>
          <div className="mt-6 border-t border-ink-50 pt-5">
            {closed ? (
              <p className="text-body-sm text-ink-500">This ticket is closed. <Link href="/my/help" className="font-semibold text-brand-700 hover:underline">Open a new one</Link> if you still need help.</p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void send()
                }}
                className="space-y-3"
              >
                {t.status === 'waiting' ? <p className="rounded-tile bg-caution-50 px-3 py-2 text-caption font-medium text-caution-700">KDC+ Support is waiting for your reply.</p> : null}
                {t.status === 'resolved' ? <p className="text-caption text-ink-500">Replying reopens this ticket.</p> : null}
                <label htmlFor="tk-reply" className="sr-only">Your reply</label>
                <Textarea id="tk-reply" className="min-h-24" value={text} onChange={(e) => setText(e.target.value.slice(0, 4000))} placeholder="Write a reply" onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send() }} />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {att.ui}
                  <Button type="submit" className="shadow-cta" disabled={busy || att.busy || !text.trim()}>
                    {busy ? <Loader2 className="animate-spin" /> : <Send />}
                    Send reply
                  </Button>
                </div>
              </form>
            )}
          </div>
        </Section>
        <Section title="Details">
          <dl className="space-y-3 text-body-sm">
            <div><dt className="text-caption text-ink-400">Status</dt><dd className="font-medium text-ink-800">{t.statusText}</dd></div>
            <div><dt className="text-caption text-ink-400">Topic</dt><dd className="font-medium text-ink-800">{t.category}</dd></div>
            <div><dt className="text-caption text-ink-400">Last update</dt><dd className="tnum font-medium text-ink-800">{dateTime(t.updated)}</dd></div>
            {t.bookingRef ? (
              <div>
                <dt className="text-caption text-ink-400">About</dt>
                <dd className="tnum font-medium">{refHref ? <Link href={refHref} className="text-brand-700 hover:underline">{t.bookingRef}</Link> : t.bookingRef}</dd>
              </div>
            ) : null}
          </dl>
        </Section>
      </div>
      <ConfirmDialog
        open={resolving}
        onOpenChange={setResolving}
        title="Mark this ticket as resolved?"
        body="Glad it’s sorted. You can reply later to reopen it."
        confirmLabel="Mark as resolved"
        cancelLabel="Not yet"
        destructive={false}
        onConfirm={async () => {
          try {
            setLocal(await resolveTicket(t.id))
            setResolving(false)
            toast.success('Ticket resolved')
          } catch (e) {
            toast.error(errorText(e))
          }
        }}
      />
    </>
  )
}
