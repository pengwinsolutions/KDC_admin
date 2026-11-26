'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Bell, Mail, MessageSquareText, Smartphone } from 'lucide-react'
import { StatusBadge, type Tone } from '@/components/data/primitives'
import { DAY, nowMs } from '@/lib/clock'
import { date, dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { can } from '@/store/session.store'
import type { CampaignState, ChannelKey, DeliveryStatus } from '@/types'

// ---------------------------------------------------------------- section nav

const SECTIONS = [
  { href: '/notifications', label: 'Inbox', exact: true, perm: null },
  { href: '/notifications/campaigns', label: 'Campaigns', perm: 'notifications.view' },
  { href: '/notifications/templates', label: 'Templates', perm: 'notifications.view' },
  { href: '/notifications/deliveries', label: 'Delivery log', perm: 'notifications.view' },
] as const

/**
 * Notifications → Inbox · Campaigns · Templates · Delivery log. The inbox is everyone's;
 * the rest follow the server's notifications.view. Hidden entirely when only the inbox shows.
 */
export function NotificationsNav() {
  const pathname = usePathname()
  // Permissions live in the session store (browser only): read after mount so server and client markup agree.
  const [visible, setVisible] = useState<readonly (typeof SECTIONS)[number][]>([])
  useEffect(() => {
    const t = setTimeout(() => setVisible(SECTIONS.filter((s) => !s.perm || can(s.perm))), 0)
    return () => clearTimeout(t)
  }, [])
  if (visible.length < 2) return null
  return (
    <nav aria-label="Notifications" className="scrollbar-thin -mx-3 mb-4 overflow-x-auto px-3 sm:mx-0 sm:px-0">
      <ul className="flex w-fit min-w-max gap-1 rounded-[14px] bg-white p-1 shadow-tile">
        {visible.map((s) => {
          const active = 'exact' in s && s.exact ? pathname === s.href : pathname === s.href || pathname.startsWith(s.href + '/')
          return (
            <li key={s.href}>
              <Link href={s.href} aria-current={active ? 'page' : undefined} className={cn('inline-flex h-9 items-center rounded-[10px] px-3.5 text-body-sm font-medium whitespace-nowrap transition-all', active ? 'bg-linear-to-r from-brand-600 to-violet-600 font-semibold text-white shadow-cta' : 'text-ink-500 hover:bg-ink-50 hover:text-ink-800')}>
                {s.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

// ---------------------------------------------------------------- labels and badges

export const CHANNELS: { key: ChannelKey; label: string; icon: React.ComponentType<{ className?: string }>; hint: string }[] = [
  { key: 'push', label: 'Push', icon: Smartphone, hint: 'To phones with the app and push on' },
  { key: 'sms', label: 'SMS', icon: MessageSquareText, hint: 'MSG91, needs a DLT-registered template' },
  { key: 'email', label: 'Email', icon: Mail, hint: 'SMTP, to people with an email address' },
  { key: 'in_app', label: 'In-app', icon: Bell, hint: 'Only the app’s inbox, no alert' },
]
export const channelLabel = (k: string) => CHANNELS.find((c) => c.key === k)?.label ?? k
export const ChannelIcon = ({ channel, className }: { channel: string; className?: string }) => {
  const Icon = CHANNELS.find((c) => c.key === channel)?.icon ?? Bell
  return <Icon className={className} aria-hidden />
}

const CAMPAIGN_TONE: Record<CampaignState, { tone: Tone; label: string }> = {
  draft: { tone: 'neutral', label: 'Draft' },
  pending_approval: { tone: 'pending', label: 'Pending approval' },
  scheduled: { tone: 'info', label: 'Approved · scheduled' },
  sending: { tone: 'info', label: 'Sending' },
  sent: { tone: 'success', label: 'Sent' },
  cancelled: { tone: 'neutral', label: 'Cancelled' },
  rejected: { tone: 'danger', label: 'Rejected' },
}
export const campaignStatusLabel = (s: CampaignState) => CAMPAIGN_TONE[s]?.label ?? s
export const CampaignBadge = ({ status }: { status: CampaignState }) => <StatusBadge label={CAMPAIGN_TONE[status]?.label ?? status} tone={CAMPAIGN_TONE[status]?.tone ?? 'neutral'} />

const DELIVERY_TONE: Record<DeliveryStatus, Tone> = { queued: 'pending', sent: 'success', delivered: 'success', failed: 'danger', skipped: 'neutral' }
export const DeliveryBadge = ({ status }: { status: DeliveryStatus }) => <StatusBadge label={status.charAt(0).toUpperCase() + status.slice(1)} tone={DELIVERY_TONE[status]} />

/** "Today, 4:10 PM", "Yesterday, …", else the date and time (IST). */
export function whenIst(iso: string | null | undefined): string {
  if (!iso) return '—'
  const g = dayGroup(iso)
  return g === 'Today' || g === 'Yesterday' ? `${g}, ${dateTime(iso).split(', ').slice(1).join(', ')}` : dateTime(iso)
}

const istDay = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(ms))
/** Today / Yesterday / Earlier, by the India calendar day. */
export function dayGroup(iso: string): 'Today' | 'Yesterday' | 'Earlier' {
  const d = istDay(Date.parse(iso))
  const now = nowMs()
  return d === istDay(now) ? 'Today' : d === istDay(now - DAY) ? 'Yesterday' : 'Earlier'
}
export const shortDate = date

// ---------------------------------------------------------------- SMS maths

const GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'
const GSM_EXT = '^{}\\[~]|€'

/**
 * How an SMS is billed: GSM-7 text fits 160 characters (153 per part when split; ^{}\[~]|€
 * count twice); anything else (₹, Hindi, curly quotes, emoji) is Unicode: 70, or 67 per part.
 */
export function smsInfo(text: string) {
  let units = 0
  let unicode = false
  for (const ch of text) {
    if (GSM.includes(ch)) units += 1
    else if (GSM_EXT.includes(ch)) units += 2
    else {
      unicode = true
      break
    }
  }
  const length = unicode ? [...text].length : units
  const single = unicode ? 70 : 160
  const part = unicode ? 67 : 153
  const segments = length === 0 ? 0 : length <= single ? 1 : Math.ceil(length / part)
  const offending = unicode ? [...new Set([...text].filter((c) => !GSM.includes(c) && !GSM_EXT.includes(c)))].slice(0, 6) : []
  return { encoding: unicode ? ('Unicode' as const) : ('GSM-7' as const), length, segments, perSegment: segments > 1 ? part : single, left: segments <= 1 ? single - length : segments * part - length, offending }
}

// ---------------------------------------------------------------- previews

export function PushPreview({ title, body, app = 'KDC+' }: { title: string; body: string; app?: string }) {
  return (
    <div className="rounded-[18px] bg-ink-900/90 p-3 text-white shadow-lift" aria-label="Push notification preview">
      <div className="mb-1.5 flex items-center gap-2 text-[11px] text-white/70">
        <span className="grid size-4 place-items-center rounded bg-brand-600 text-[8px] font-bold">K</span>
        {app} · now
      </div>
      <div className="line-clamp-1 text-[13px] font-semibold">{title || 'Title'}</div>
      <div className="line-clamp-3 text-[13px] text-white/85">{body || 'Message'}</div>
    </div>
  )
}

export function SmsPreview({ body, sender = 'KDCPLS' }: { body: string; sender?: string }) {
  const info = smsInfo(body)
  return (
    <div aria-label="SMS preview">
      <div className="mb-1 text-center text-[11px] text-ink-400">{sender}</div>
      <div className="max-w-[92%] rounded-2xl rounded-bl-sm bg-ink-50 px-3 py-2 text-[13px] break-words whitespace-pre-wrap text-ink-800">{body || 'Message'}</div>
      <div className="tnum mt-1.5 text-caption text-ink-500">
        {info.length} chars · {info.encoding} · {info.segments} segment{info.segments === 1 ? '' : 's'}
        {info.offending.length ? <span className="text-caution-700"> · Unicode because of {info.offending.map((c) => `“${c}”`).join(' ')}</span> : null}
      </div>
    </div>
  )
}

export function EmailPreview({ subject, body, app = 'KDC+' }: { subject: string; body: string; app?: string }) {
  return (
    <div className="overflow-hidden rounded-chip ring-1 ring-ink-100" aria-label="Email preview">
      <div className="border-b border-ink-50 bg-ink-50/60 px-3 py-2 text-caption">
        <div className="truncate text-ink-500">From: {app} &lt;no-reply&gt;</div>
        <div className="truncate font-semibold text-ink-800">{subject || 'Subject'} · {app}</div>
      </div>
      <div className="px-3 py-3 text-body-sm break-words whitespace-pre-wrap text-ink-700">
        {body || 'Message'}
        <p className="mt-3 border-t border-ink-50 pt-2 text-caption text-ink-400">— {app}. You can turn these messages off in the app under Settings → Notifications.</p>
      </div>
    </div>
  )
}

export function InAppPreview({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex gap-2.5 rounded-chip bg-white p-3 ring-1 ring-ink-100" aria-label="In-app inbox preview">
      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-600" aria-hidden />
      <div className="min-w-0">
        <div className="truncate text-body-sm font-semibold text-ink-900">{title || 'Title'}</div>
        <div className="line-clamp-3 text-caption text-ink-500">{body || 'Message'}</div>
      </div>
    </div>
  )
}

export function ChannelPreview({ channel, title, body }: { channel: ChannelKey; title: string; body: string }) {
  if (channel === 'push') return <PushPreview title={title} body={body} />
  if (channel === 'sms') return <SmsPreview body={body} />
  if (channel === 'email') return <EmailPreview subject={title} body={body} />
  return <InAppPreview title={title} body={body} />
}

/** A character counter that turns amber near the limit and red past it. */
export function Counter({ value, max, label }: { value: number; max: number; label?: string }) {
  return (
    <span className={cn('tnum text-caption', value > max ? 'font-medium text-critical-700' : value > max * 0.9 ? 'text-caution-700' : 'text-ink-400')} aria-live="polite">
      {label ? `${label}: ` : ''}
      {value}/{max}
    </span>
  )
}
