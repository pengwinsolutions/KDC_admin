'use client'
import type { MeView } from '@/services/portal/patient'
import { useSessionStore } from '@/store/session.store'

/** After the profile is saved: the portal's frame shows the new name, and the setup gate opens. */
export function adoptMe(me: MeView) {
  const s = useSessionStore.getState()
  if (!s.session) return
  s.signIn({ ...s.session, name: me.name?.trim() || `+91 ${me.mobile}`, email: me.email ?? '', profileCompleted: me.profileCompleted }, s.accessToken ?? undefined)
}
