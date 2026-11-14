import { LIVE } from '@/lib/api/config'

/**
 * The panel's clock. Live: the real time. Demo: the KDC+ prototype family is set
 * on Monday 5 Oct 2026 at 11:30 AM IST (the doctor app's "Today"), so seeded data
 * is fully deterministic and lines up with the two mobile apps; records created
 * during a session take that moment plus the seconds elapsed since the page loaded.
 */
export const DEMO_NOW = new Date('2026-10-05T11:30:00+05:30').getTime()
const loadedAt = Date.now()

export const nowMs = () => (LIVE ? Date.now() : DEMO_NOW + (Date.now() - loadedAt))
export const nowIso = () => new Date(nowMs()).toISOString()
export const DAY = 86_400_000
