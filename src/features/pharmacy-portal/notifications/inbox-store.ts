'use client'
/**
 * What the header bell, its dropdown and the Notifications page share: the
 * inbox summary (badge, per-category unread) and the latest few rows, refreshed
 * by the bell's poll and after anything the page changes. Keyed by the signed-in
 * account, so another sign-in never sees the previous one's inbox.
 */
import { create } from 'zustand'
import { getSummary, listInbox, NEW_ORDERS, type InboxSummary, type PortalNotification } from './api'

export const LATEST = 8

interface State {
  key: string | null
  summary: InboxSummary | null
  latest: PortalNotification[] | null
  error: string | null
  /** When the last refresh finished (ms). */
  at: number
}

export const useInboxStore = create<State>(() => ({ key: null, summary: null, latest: null, error: null, at: 0 }))

let inFlight: Promise<void> | null = null

/** Loads the summary and the latest rows for `key`'s inbox. Concurrent calls share one request pair. */
export function refreshInbox(key: string): Promise<void> {
  if (inFlight) return inFlight
  inFlight = (async () => {
    try {
      const [summary, latest] = await Promise.all([getSummary(), listInbox({ limit: LATEST })])
      if (useInboxStore.getState().key !== key) return
      useInboxStore.setState({ summary, latest: latest?.rows ?? [], error: null, at: Date.now() })
    } catch (e) {
      if (useInboxStore.getState().key === key) useInboxStore.setState({ error: e instanceof Error ? e.message : 'Couldn’t load notifications', at: Date.now() })
    } finally {
      inFlight = null
    }
  })()
  return inFlight
}

/** Switches the store to another account's inbox (clears what was there). */
export function bindInbox(key: string | null) {
  if (useInboxStore.getState().key !== key) useInboxStore.setState({ key, summary: null, latest: null, error: null, at: 0 })
}

/** Optimistic local change after the page or dropdown marks rows read/unread or deletes one; a refresh follows. */
export function patchLatest(change: (rows: PortalNotification[]) => PortalNotification[], unreadDelta = 0, category?: string) {
  const { latest, summary } = useInboxStore.getState()
  useInboxStore.setState({
    latest: latest ? change(latest) : latest,
    summary: summary
      ? {
          ...summary,
          unread: Math.max(0, summary.unread + unreadDelta),
          categories: summary.categories.map((c) => (c.category === category ? { ...c, unread: Math.max(0, c.unread + unreadDelta) } : c)),
        }
      : summary,
  })
}

export const unreadOf = (s: InboxSummary | null, category: string) => s?.categories.find((c) => c.category === category)?.unread ?? 0
export const newOrdersUnread = (s: InboxSummary | null) => unreadOf(s, NEW_ORDERS)
