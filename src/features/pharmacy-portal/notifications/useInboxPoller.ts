'use client'
/**
 * Keeps the Partner portal's inbox live while the portal is open: polls every
 * 30 s while the tab is visible (paused when hidden, and refreshed as soon as it
 * is visible again), and draws attention to new orders: a toast per new order
 * with "Open", the tab title's "(2) …" badge, and the chime unless muted.
 * Mounted once, by the header bell.
 */
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { toast } from 'sonner'
import { LIVE } from '@/lib/api/config'
import { kindOf, useSessionStore } from '@/store/session.store'
import { hrefOf, setRead, type PortalNotification } from './api'
import { chime, loadChimeSetting, unlockChimeOnFirstGesture } from './chime'
import { bindInbox, newOrdersUnread, patchLatest, refreshInbox, useInboxStore } from './inbox-store'

export const POLL_MS = 30_000
const NEW_ORDER_EVENT = 'pharmacy.order_assigned'
const TITLE_BADGE = /^\(\d+\+?\)\s/

/** The signed-in partner's inbox key (null outside the Partner portal, or in the demo). */
export function useInboxKey(): string | null {
  const session = useSessionStore((s) => s.session)
  return LIVE && session && kindOf(session) === 'pharmacy' ? `${session.email}|${session.pharmacy?.code ?? ''}` : null
}

/** Opens a notification: marks it read (optimistically) and goes where it leads. */
export function openNotification(n: PortalNotification, push: (href: string) => void, key: string | null) {
  if (n.unread) {
    patchLatest((rows) => rows.map((r) => (r.id === n.id ? { ...r, unread: false } : r)), -1, n.category)
    void setRead(n.id, true)
      .catch(() => undefined)
      .finally(() => key && void refreshInbox(key))
  }
  const href = hrefOf(n)
  if (href) push(href)
}

export function useInboxPoller() {
  const router = useRouter()
  const key = useInboxKey()
  const newOrders = useInboxStore((s) => (s.key === key ? newOrdersUnread(s.summary) : 0))

  useEffect(() => bindInbox(key), [key])

  // The poll: only while visible.
  useEffect(() => {
    if (!key) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    const visible = () => document.visibilityState === 'visible'
    const schedule = () => {
      clearTimeout(timer)
      if (!stopped && visible()) timer = setTimeout(run, POLL_MS)
    }
    const run = async () => {
      await refreshInbox(key)
      schedule()
    }
    const onVisibility = () => {
      if (!visible()) return clearTimeout(timer)
      if (Date.now() - useInboxStore.getState().at > 5_000) void run()
      else schedule()
    }
    void run()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [key])

  // Attention: compare each refresh with the one before. The first load is the baseline (no toasts for old orders).
  useEffect(() => {
    if (!key) return
    loadChimeSetting()
    const release = unlockChimeOnFirstGesture()
    let before: number | null = null
    let seen = 0
    const unsubscribe = useInboxStore.subscribe((s) => {
      if (s.key !== key || !s.summary || !s.latest) return
      const now = newOrdersUnread(s.summary)
      const top = s.latest.reduce((m, n) => Math.max(m, n.id), seen)
      if (before !== null && now > before) {
        // Only rows newer than anything seen: marking an old one unread again doesn't ring.
        const fresh = s.latest.filter((n) => n.event === NEW_ORDER_EVENT && n.unread && n.id > seen)
        if (fresh.length) {
          announce(fresh, Math.max(fresh.length, now - before), (n) => openNotification(n, (h) => router.push(h), key), () => router.push('/pharmacy-portal/orders'))
          chime(Math.max(...fresh.map((n) => n.id)))
        }
      }
      before = now
      seen = top
    })
    return () => {
      unsubscribe()
      release()
    }
  }, [key, router])

  // The tab title's badge: unread new orders. Re-applied when a page sets its own title.
  useEffect(() => {
    const count = key ? newOrders : 0
    const apply = () => {
      const base = document.title.replace(TITLE_BADGE, '')
      const next = count ? `(${count > 99 ? '99+' : count}) ${base}` : base
      if (document.title !== next) document.title = next
    }
    apply()
    const observer = new MutationObserver(apply)
    observer.observe(document.head, { subtree: true, childList: true, characterData: true })
    return () => {
      observer.disconnect()
      document.title = document.title.replace(TITLE_BADGE, '')
    }
  }, [key, newOrders])
}

function announce(fresh: PortalNotification[], total: number, open: (n: PortalNotification) => void, openAll: () => void) {
  if (fresh.length === 1 && total === 1) {
    const n = fresh[0]
    toast(n.title, { id: `pharmacy-notice-${n.id}`, description: n.body, duration: 20_000, action: { label: 'Open', onClick: () => open(n) } })
    return
  }
  const codes = fresh.map((n) => (typeof n.data?.code === 'string' ? n.data.code : null)).filter(Boolean) as string[]
  toast(`${total} new orders`, { id: `pharmacy-notice-${fresh[0].id}`, description: codes.slice(0, 4).join(', ') + (codes.length > 4 ? ` and ${codes.length - 4} more` : ''), duration: 20_000, action: { label: 'Open', onClick: openAll } })
}
