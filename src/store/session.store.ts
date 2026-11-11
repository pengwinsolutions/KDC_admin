'use client'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export interface AdminSession {
  email: string
  name: string
  role: string
  signedInAt: string
}

interface SessionState {
  session: AdminSession | null
  signIn: (s: AdminSession) => void
  signOut: () => void
}

/** Mock session, kept in local state. Swap for the NestJS auth cookie later. */
export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      session: null,
      signIn: (session) => set({ session }),
      signOut: () => set({ session: null }),
    }),
    { name: 'kdc-admin-session', storage: createJSONStorage(() => localStorage) },
  ),
)
