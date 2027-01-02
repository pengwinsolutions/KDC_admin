'use client'
import { forgetReads } from '@/lib/api/activity'
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { LIVE } from '@/lib/api/config'
import { PORTAL_HOME, portalOfPath } from '@/lib/portal'

/** Which portal a session belongs to: the KDC+ team (admin), a pharmacy partner, or a patient. */
export type AccountKind = 'admin' | 'pharmacy' | 'patient'

export interface PharmacyInfo {
  code: string
  name: string
  status: string
  city?: string | null
  locality?: string | null
  phone?: string | null
}

export interface AdminSession {
  /** The account's id: tells a tab that another account signed in from another one. */
  userId?: number | string
  /** Missing on demo sessions saved before portals existed: those are admins. */
  kind?: AccountKind
  email: string
  name: string
  /** What the account menu shows under the name: Super Admin, a role name, Pharmacy owner, Pharmacy staff, Patient. */
  role: string
  signedInAt: string
  /** Permission slugs (`patients.view`…). Live mode only; the demo grants everything. */
  permissions?: string[]
  /** Pharmacy portal: the partner store and whether this person owns it. */
  pharmacy?: PharmacyInfo
  pharmacyRole?: 'owner' | 'employee'
  /** Pharmacy portal: signed in with a password KDC+ set; it must be changed before anything else (the server refuses the rest). */
  mustChangePassword?: boolean
  /** Patient portal: the signed-in mobile number, and whether onboarding was finished in the app. */
  mobile?: string
  profileCompleted?: boolean
}

/** Alias used by the portals. */
export type Session = AdminSession

export const kindOf = (s: AdminSession | null | undefined): AccountKind => s?.kind ?? 'admin'

/** Each account type's home page. */
export const HOME: Record<AccountKind, string> = PORTAL_HOME

/** The portal a path belongs to (sign-in pages included: /partner/login is the Partner portal's). */
export const portalOf = (pathname: string): AccountKind => portalOfPath(pathname)

/** One portal's session in this tab. */
interface Slot {
  session: AdminSession | null
  accessToken: string | null
  restored: boolean
  offline: boolean
}

interface SessionState {
  /**
   * The portal this tab is showing (from the address). `session`, `accessToken`,
   * `restored` and `offline` are that portal's; each portal keeps its own token,
   * so the Admin console and the Partner portal can be signed in side by side.
   */
  portal: AccountKind
  session: AdminSession | null
  /** Live mode: the short-lived access token, kept in memory only. */
  accessToken: string | null
  /** Live mode: the first session check (restoring from the cookie) has finished. */
  restored: boolean
  /** Live mode: restoring the session failed because the server couldn't be reached (retrying). */
  offline: boolean
  /** The other portals' sessions in this tab. */
  others: Partial<Record<AccountKind, Slot>>
  /** Switches the current portal (on navigation): parks this one's session and brings back the other's. */
  activate: (portal: AccountKind) => void
  /** Stores a sign-in in its own portal's slot (the current one when it matches). */
  signIn: (s: AdminSession, accessToken?: string) => void
  setAccessToken: (token: string | null, portal?: AccountKind) => void
  markRestored: (portal?: AccountKind) => void
  setOffline: (offline: boolean, portal?: AccountKind) => void
  /** Ends this tab's session of the current portal (or the one named); other portals are untouched. */
  signOut: (portal?: AccountKind) => void
}

/** Live mode stores nothing in the browser: refresh tokens are httpOnly cookies of this app's /session routes. */
const nowhere: StateStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }

const emptySlot = (): Slot => ({ session: null, accessToken: null, restored: !LIVE, offline: false })
const initialPortal = (): AccountKind => (typeof window === 'undefined' ? 'admin' : portalOfPath(window.location.pathname))

export const useSessionStore = create<SessionState>()(
  persist(
    (set, get) => {
      /** Applies a change to one portal's slot, wherever it is kept. */
      const patch = (portal: AccountKind | undefined, change: Partial<Slot>) => {
        const s = get()
        const target = portal ?? s.portal
        if (target === s.portal) set(change)
        else set({ others: { ...s.others, [target]: { ...(s.others[target] ?? emptySlot()), ...change } } })
      }
      return {
        portal: initialPortal(),
        ...emptySlot(),
        others: {},
        activate: (portal) => {
          const s = get()
          if (portal === s.portal) return
          const parked: Slot = { session: s.session, accessToken: s.accessToken, restored: s.restored, offline: s.offline }
          const next = s.others[portal] ?? emptySlot()
          set({ portal, ...next, others: { ...s.others, [s.portal]: parked, [portal]: undefined } })
        },
        signIn: (session, accessToken) => {
          forgetReads()
          patch(kindOf(session), { session, accessToken: accessToken ?? null, restored: true, offline: false })
        },
        setAccessToken: (accessToken, portal) => patch(portal, { accessToken }),
        markRestored: (portal) => patch(portal, { restored: true }),
        setOffline: (offline, portal) => patch(portal, { offline }),
        signOut: (portal) => {
          forgetReads()
          patch(portal, { session: null, accessToken: null })
        },
      }
    },
    {
      name: 'kdc-admin-session',
      storage: createJSONStorage(() => (LIVE || typeof localStorage === 'undefined' ? nowhere : localStorage)),
      partialize: (s) => ({ session: LIVE ? null : s.session }),
    },
  ),
)

/** Whether the signed-in admin holds a permission. The demo allows everything. */
export function can(slug: string): boolean {
  const session = useSessionStore.getState().session
  if (kindOf(session) !== 'admin') return false
  if (!LIVE) return true
  return session?.permissions?.includes(slug) ?? false
}

/**
 * Where someone who runs only their own team finds it, instead of KDC+'s Admin users & roles, whatever else their role was given:
 * a hospital's main login its employees, a Pharmacy Admin the Pharmacy Employees. Null for everyone else.
 */
export function ownTeamPage(): string | null {
  if (!LIVE || useSessionStore.getState().session?.role === 'Super Admin') return null
  if (can('hospital_team.edit') && !can('doctors.view')) return '/hospital/team'
  return can('pharmacy_team.edit') ? '/pharmacy/team' : null
}

/** Whether the signed-in admin manages pharmacies themselves (partner logins, status, commission, licence and tax details), as the server: approvers and operations, not a Pharmacy Employee. */
export const managesPharmacies = () => can('pharmacy.approve') || can('agents.edit')
