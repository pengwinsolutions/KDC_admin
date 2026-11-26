'use client'
/**
 * The Partner portal header's bell: unread badge, a dropdown with the latest
 * notices (open, mark all read, mute the chime) and a link to the full page.
 * It also runs the inbox poll and the new-order attention (useInboxPoller).
 */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Popover } from 'radix-ui'
import { Bell, CheckCheck, Loader2, Volume2, VolumeX } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { readAll, type PortalNotification } from './api'
import { setChimeMuted, useChimeStore } from './chime'
import { newOrdersUnread, patchLatest, refreshInbox, useInboxStore } from './inbox-store'
import { EmptyInbox, NotificationItem } from './NotificationItem'
import { openNotification, useInboxKey, useInboxPoller } from './useInboxPoller'

export const NOTIFICATIONS_HREF = '/pharmacy-portal/notifications'

export function MuteToggle({ className, withLabel }: { className?: string; withLabel?: boolean }) {
  const muted = useChimeStore((s) => s.muted)
  const label = muted ? 'Turn the new-order sound on' : 'Mute the new-order sound'
  return (
    <Button variant="ghost" size={withLabel ? 'sm' : 'icon-sm'} className={className} aria-pressed={muted} aria-label={label} title={label} onClick={() => setChimeMuted(!muted)}>
      {muted ? <VolumeX /> : <Volume2 />}
      {withLabel ? (muted ? 'Sound off' : 'Sound on') : null}
    </Button>
  )
}

export function PharmacyNotificationsBell() {
  useInboxPoller()
  const router = useRouter()
  const key = useInboxKey()
  const [open, setOpen] = useState(false)
  const [marking, setMarking] = useState(false)
  const { summary, latest, error } = useInboxStore()
  if (!key) return null
  const unread = summary?.unread ?? 0
  const urgent = newOrdersUnread(summary) > 0
  const badge = unread > 99 ? '99+' : String(unread)

  const onOpenChange = (o: boolean) => {
    setOpen(o)
    if (o) void refreshInbox(key)
  }
  const go = (n: PortalNotification) => {
    setOpen(false)
    openNotification(n, (h) => router.push(h), key)
  }
  const markAll = async () => {
    setMarking(true)
    try {
      await readAll()
      patchLatest((rows) => rows.map((r) => ({ ...r, unread: false })))
      await refreshInbox(key)
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setMarking(false)
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Bell />
          {unread ? (
            <span className={cn('tnum absolute top-1 right-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] leading-none font-bold text-white ring-2 ring-white', urgent ? 'bg-critical-600' : 'bg-brand-600')} aria-hidden>
              {badge}
            </span>
          ) : null}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} collisionPadding={12} className="z-[60] flex max-h-[min(560px,calc(100dvh-80px))] w-[min(380px,calc(100vw-24px))] flex-col rounded-card bg-white shadow-lift animate-fade-in" aria-label="Notifications">
          <div className="flex items-center gap-1 border-b border-ink-50 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="font-display text-[15px] leading-5 font-bold text-ink-900">Notifications</p>
              <p className="text-caption text-ink-400">{unread ? `${unread} unread` : 'You’re all caught up'}</p>
            </div>
            <MuteToggle />
            <Button variant="ghost" size="sm" onClick={() => void markAll()} disabled={!unread || marking}>
              {marking ? <Loader2 className="animate-spin" /> : <CheckCheck />}
              Mark all read
            </Button>
          </div>
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-1.5">
            {!latest ? (
              error ? (
                <p className="px-3 py-6 text-center text-body-sm text-ink-500" role="alert">{error}</p>
              ) : (
                <div className="space-y-2 p-2" aria-busy>
                  {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
                </div>
              )
            ) : latest.length === 0 ? (
              <EmptyInbox />
            ) : (
              <ul className="space-y-0.5">
                {latest.map((n) => (
                  <li key={n.id}>
                    <NotificationItem n={n} compact onOpen={go} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="border-t border-ink-50 p-1.5">
            <Link href={NOTIFICATIONS_HREF} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-center text-body-sm font-semibold text-brand-700 hover:bg-brand-50">
              View all notifications
            </Link>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
