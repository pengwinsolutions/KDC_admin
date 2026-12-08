'use client'
import { useEffect } from 'react'
import { create } from 'zustand'
import { LIVE } from '@/lib/api/config'
import { errorText } from '@/lib/api/errors'
import { getOnboarding, isOnboarding, type OnboardingView } from '@/services/portal/onboarding'
import { useSessionStore } from '@/store/session.store'

/**
 * The store's onboarding (GET /pharmacy-portal/onboarding), shared by the portal shell (which
 * gates the operational pages while the store isn't approved yet) and the onboarding wizard.
 */
interface State {
  /** The pharmacy it belongs to, so another sign-in never sees it. */
  code: string | null
  view: OnboardingView | null
  error: string | null
}

const useOnboardingStore = create<State>(() => ({ code: null, view: null, error: null }))
let inFlight: string | null = null

/** Keeps the session's store status in step with the server's (an approval while signed in opens the portal). */
function syncSession(status: string) {
  const { session, accessToken } = useSessionStore.getState()
  if (!session?.pharmacy || session.pharmacy.status === status) return
  useSessionStore.getState().signIn({ ...session, pharmacy: { ...session.pharmacy, status } }, accessToken ?? undefined)
}

/** Fetches the onboarding view now. */
export async function reloadOnboarding() {
  const code = useSessionStore.getState().session?.pharmacy?.code ?? null
  if (!code || inFlight === code) return
  inFlight = code
  try {
    const view = await getOnboarding()
    if (useSessionStore.getState().session?.pharmacy?.code !== code) return
    useOnboardingStore.setState({ code, view, error: null })
    syncSession(view.status)
  } catch (e) {
    useOnboardingStore.setState((s) => ({ code, view: s.code === code ? s.view : null, error: errorText(e) }))
  } finally {
    if (inFlight === code) inFlight = null
  }
}

/** A fresh copy from a save or submit. */
export function setOnboardingView(view: OnboardingView) {
  const code = useSessionStore.getState().session?.pharmacy?.code ?? null
  useOnboardingStore.setState({ code, view, error: null })
  syncSession(view.status)
}

/** The view for the signed-in store (null while loading), and the last error. */
export function useOnboarding() {
  const code = useSessionStore((s) => s.session?.pharmacy?.code ?? null)
  const st = useOnboardingStore()
  const mine = st.code === code
  return { view: mine ? st.view : null, error: mine ? st.error : null }
}

/**
 * Whether the portal is gated by onboarding: the store is onboarding or in review (KDC+ hasn't
 * approved it yet). From the session until the view arrives, then from the view. Mounted once by the shell.
 */
export function useOnboardingGate(): boolean {
  const status = useSessionStore((s) => s.session?.pharmacy?.status ?? null)
  const code = useSessionStore((s) => s.session?.pharmacy?.code ?? null)
  // The server refuses everything until a KDC+-set password is changed: fetch after that.
  const mustChange = useSessionStore((s) => Boolean(s.session?.mustChangePassword))
  const { view } = useOnboarding()
  const gated = LIVE && isOnboarding(view?.status ?? status)
  useEffect(() => {
    if (LIVE && code && !mustChange && isOnboarding(status)) void reloadOnboarding()
  }, [code, status, mustChange])
  // Coming back to the tab picks up KDC+'s decision (approved, or changes requested).
  useEffect(() => {
    if (!gated) return
    const again = () => document.visibilityState === 'visible' && void reloadOnboarding()
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [gated])
  return gated
}
