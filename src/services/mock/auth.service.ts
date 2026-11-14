import type { AdminSession } from '@/store/session.store'
import { nowIso } from '@/lib/clock'
import { respond, ApiError, db } from './core'

const nameFromEmail = (email: string) =>
  email.split('@')[0].split(/[._-]+/).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ')

/** POST /v1/auth/login. Mock rule: any valid email with a password of 8 or more characters. */
export function login(email: string, password: string): Promise<AdminSession> {
  return respond(() => {
    if (password.length < 8) throw new ApiError('Password must be at least 8 characters.', 401)
    const known = db().adminUsers.find((u) => u.email === email.toLowerCase())
    const role = known ? db().roles.find((r) => r.id === known.roleId)?.name : undefined
    return { email, name: known?.name ?? nameFromEmail(email), role: role ?? 'Super Admin', signedInAt: nowIso() }
  }, 500)
}
