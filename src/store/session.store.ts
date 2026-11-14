'use client'
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { LIVE } from '@/lib/api/config'

export interface AdminSession {
  email: string
  name: string
  role: string
  signedInAt: string
  /** Permission slugs (`patients.view`…). Live mode only; the demo grants everything. */
  permissions?: string[]
}

interface SessionState {
  session: AdminSession | null
  /** Live mode: the short-lived access token, kept in memory only. */
  accessToken: string | null
  /** Live mode: the first session check (restoring from the cookie) has finished. */
  restored: boolean
  /** Live mode: restoring the session failed because the server couldn't be reached (retrying). */
  offline: boolean
  signIn: (s: AdminSession, accessToken?: string) => void
  setAccessToken: (token: string | null) => void
  markRestored: () => void
  setOffline: (offline: boolean) => void
  signOut: () => void
}

/** Live mode stores nothing in the browser: the refresh token is an httpOnly cookie of this app's /session routes. */
const nowhere: StateStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }

export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      session: null,
      accessToken: null,
      restored: !LIVE,
      offline: false,
      signIn: (session, accessToken) => set({ session, accessToken: accessToken ?? null, restored: true }),
      setAccessToken: (accessToken) => set({ accessToken }),
      markRestored: () => set({ restored: true }),
      setOffline: (offline) => set({ offline }),
      signOut: () => set({ session: null, accessToken: null }),
    }),
    {
      name: 'kdc-admin-session',
      storage: createJSONStorage(() => (LIVE || typeof localStorage === 'undefined' ? nowhere : localStorage)),
      partialize: (s) => ({ session: LIVE ? null : s.session }),
    },
  ),
)

/** Whether the signed-in admin holds a permission. The demo allows everything. */
export function can(slug: string): boolean {
  if (!LIVE) return true
  return useSessionStore.getState().session?.permissions?.includes(slug) ?? false
}
