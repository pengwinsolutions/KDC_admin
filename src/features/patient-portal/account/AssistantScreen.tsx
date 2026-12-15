'use client'
/**
 * KDC+ Assistant (the app's assistant.tsx): ask about bookings, orders, payments or general health.
 * The AI answers once an admin switches it on; until then the Help FAQs do. The chat lives on this
 * page only: leaving it clears it.
 */
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, BotMessageSquare, ChevronRight, FlaskConical, MessageSquare, Package, Phone, Send, ShieldCheck, Timer, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { getSupportContacts } from '@/services/portal/patient-account'
import { MAX_LENGTH, answerFromHelp, askAssistant, getAssistantStatus, type AssistantTurn } from '@/services/portal/patient-assistant'
import { useSessionStore } from '@/store/session.store'
import { SUPPORT_PHONE, TicketDialog } from './HelpScreen'

const SUGGESTIONS = [
  { text: 'How do I book a home blood test?', icon: FlaskConical },
  { text: 'Where is my medicine order?', icon: Package },
  { text: 'How do I prepare for a fasting test?', icon: Timer },
  { text: 'How do I join my video consultation?', icon: Video },
]

function BotAvatar({ className }: { className?: string }) {
  return (
    <span className={cn('grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white', className)} aria-hidden>
      <BotMessageSquare className="size-1/2" />
    </span>
  )
}

export function AssistantScreen() {
  const router = useRouter()
  const name = useSessionStore((s) => s.session?.name)
  const first = name && !name.startsWith('+') ? name.split(' ')[0] : ''
  const status = useResource(getAssistantStatus)
  const ai = status.data?.available === true
  const phone = useResource(getSupportContacts).data?.phone ?? SUPPORT_PHONE
  const [turns, setTurns] = useState<AssistantTurn[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [contact, setContact] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Only once there's a conversation, so the welcome card stays in view on open.
    if (turns.length) end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [turns.length, busy, failed])

  const ask = async (question: string, history: AssistantTurn[]) => {
    const body = question.trim().slice(0, MAX_LENGTH)
    // Until the status is known, the wrong one of AI and Help could answer.
    if (!body || busy || (status.loading && !status.data)) return
    const next: AssistantTurn[] = [...history, { role: 'user', text: body }]
    setTurns(next)
    setText('')
    setFailed(null)
    setBusy(true)
    try {
      const reply = ai ? (await askAssistant(next)).reply : await answerFromHelp(body)
      setTurns([...next, { role: 'assistant', text: reply }])
    } catch (e) {
      setFailed(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const retry = () => {
    const last = turns[turns.length - 1]
    if (last?.role === 'user') void ask(last.text, turns.slice(0, -1))
  }

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-11rem)] max-w-3xl flex-col lg:min-h-[calc(100dvh-7rem)]">
      <div className="flex-1 space-y-4 pb-4">
        <section className="relative overflow-hidden rounded-card bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white shadow-card sm:p-6">
          <span className="pointer-events-none absolute -top-10 -right-10 size-36 rounded-full bg-white/10" aria-hidden />
          <div className="relative flex items-center gap-3.5">
            <BotAvatar className="size-13 bg-white/20 bg-none ring-1 ring-white/30" />
            <div className="min-w-0">
              <h1 className="font-display text-title-sm font-bold">KDC+ Assistant</h1>
              <p className="text-caption text-white/75">{first ? `Hi ${first} 👋` : 'Hi there 👋'} · {ai ? 'AI help, not a doctor' : 'Replies instantly'}</p>
            </div>
          </div>
          <p className="relative mt-3.5 text-body-sm text-white/90">
            {ai
              ? 'Ask me about booking doctors and lab tests, your orders, payments, or general health questions. I’m not a doctor, so I can’t diagnose or prescribe.'
              : 'Ask me about booking doctors and lab tests, your orders or payments, and I’ll find the answer for you.'}
          </p>
        </section>

        <a href="tel:108" className="flex items-center gap-2.5 rounded-tile bg-critical-50 px-4 py-2.5 text-body-sm text-critical-700 focus-visible:outline-2 focus-visible:outline-critical-600">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <span className="flex-1">Medical emergency? Call <strong>108</strong> now</span>
          <ChevronRight className="size-4 shrink-0" aria-hidden />
        </a>

        {turns.length === 0 ? (
          <div>
            <h2 className="mb-2.5 text-caption font-bold tracking-[0.08em] text-ink-400 uppercase">Popular questions</h2>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button key={s.text} type="button" onClick={() => void ask(s.text, [])} className="flex items-center gap-3 rounded-card bg-white p-3.5 text-left shadow-tile transition-all hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-brand-600">
                  <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-brand-50 text-brand-700"><s.icon className="size-4" aria-hidden /></span>
                  <span className="min-w-0 flex-1 text-body-sm font-semibold text-ink-900">{s.text}</span>
                  <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div role="log" aria-live="polite" aria-label="Conversation" className="space-y-3.5">
          {turns.map((t, i) =>
            t.role === 'user' ? (
              <p key={i} className="ml-auto w-fit max-w-[82%] rounded-[20px] rounded-br-[6px] bg-gradient-to-br from-brand-500 to-brand-700 px-4 py-3 text-body break-words whitespace-pre-wrap text-white shadow-tile">{t.text}</p>
            ) : (
              <div key={i} className="flex max-w-[90%] items-end gap-2">
                <BotAvatar />
                <p className="min-w-0 rounded-[20px] rounded-bl-[6px] bg-white px-4 py-3 text-body break-words whitespace-pre-wrap text-ink-900 shadow-tile">{t.text}</p>
              </div>
            ),
          )}
          {busy ? (
            <div className="flex items-end gap-2">
              <BotAvatar />
              <p className="animate-pulse rounded-[20px] rounded-bl-[6px] bg-white px-4 py-3 text-body-sm text-ink-400 shadow-tile">{ai ? 'Thinking…' : 'Searching help…'}</p>
            </div>
          ) : null}
        </div>
        {failed ? (
          <p className="ml-10 w-fit rounded-tile bg-critical-50 px-4 py-3 text-body-sm text-critical-700" role="alert">
            {failed} <button type="button" onClick={retry} className="font-semibold text-brand-700 underline-offset-2 hover:underline">Try again</button>
          </p>
        ) : null}
        <div ref={end} className="scroll-mb-64" />
      </div>

      <div className="sticky bottom-16 -mx-3 space-y-2.5 border-t border-ink-50 bg-white/95 px-3 py-3 backdrop-blur sm:mx-0 sm:rounded-card sm:border-0 sm:px-4 sm:shadow-card lg:bottom-4">
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" className="flex-1" onClick={() => setContact(true)}><MessageSquare />Talk to support</Button>
          <Button asChild variant="secondary" size="sm" className="flex-1"><a href={`tel:${phone.replace(/[^\d+]/g, '')}`}><Phone />Call support</a></Button>
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void ask(text, turns)
          }}
        >
          <Textarea
            rows={1}
            value={text}
            maxLength={MAX_LENGTH}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends, Shift+Enter is a new line; Enter that picks a suggestion in an input method doesn't send.
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              void ask(text, turns)
            }}
            placeholder="Type your question…"
            aria-label="Your question"
            className="field-sizing-content max-h-32 min-h-12 flex-1 resize-none rounded-[24px] px-4 py-3 text-body"
          />
          <Button type="submit" size="icon" className="size-12 rounded-full shadow-cta" disabled={busy || !text.trim()} aria-label="Send"><Send /></Button>
        </form>
        <p className="flex items-center justify-center gap-1 text-center text-[11px] text-ink-400">
          <ShieldCheck className="size-3 shrink-0" aria-hidden />
          {ai ? 'AI answers can be wrong. For your health, always check with a doctor.' : 'Not medical advice. For your health, always check with a doctor.'}
        </p>
      </div>

      <TicketDialog
        open={contact}
        // What was already asked, so the team sees it.
        draft={turns.filter((t) => t.role === 'user').map((t) => t.text).join('\n').slice(-1500)}
        onClose={() => setContact(false)}
        onSent={(id) => router.push(`/my/help/tickets/${encodeURIComponent(id)}`)}
      />
    </div>
  )
}
