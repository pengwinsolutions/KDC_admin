import type { ListParams, SystemSettings } from '@/types'
import { audit, commit, db, query, resetDb, respond } from './core'

/** GET /v1/settings */
export const getSettings = () => respond(() => ({ ...db().settings }))

/** PATCH /v1/settings */
export const updateSettings = (input: Partial<SystemSettings>, section: string) =>
  respond(() => {
    const d = db()
    d.settings = { ...d.settings, ...input }
    commit('settings')
    audit('Updated system settings', section)
    return { ...d.settings }
  })

/** GET /v1/audit-log */
export const listAudit = (params: ListParams) =>
  respond(() => query(db().audit, params, { search: ['actor', 'action', 'entity'] }))

/** Demo only: discards every local change and returns to the seeded dataset. */
export const resetDemoData = () => respond(() => { resetDb(); return true }, 200)
