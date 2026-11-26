'use client'
/**
 * The tests chosen so far (the app's diagnostics draft, with several tests). Kept for
 * this browser tab (sessionStorage) so search, test pages and the booking share it.
 */
import { useEffect } from 'react'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { LabTest } from '@/services/portal/patient-labs'

/** The server takes up to 10 tests in one booking. */
export const MAX_TESTS = 10

interface Cart {
  tests: LabTest[]
  toggle: (t: LabTest) => void
  add: (t: LabTest) => void
  remove: (code: string) => void
  clear: () => void
}

export const useLabCart = create<Cart>()(
  persist(
    (set, get) => ({
      tests: [],
      toggle: (t) => (get().tests.some((x) => x.code === t.code) ? get().remove(t.code) : get().add(t)),
      add: (t) => set((s) => (s.tests.some((x) => x.code === t.code) || s.tests.length >= MAX_TESTS ? s : { tests: [...s.tests, t] })),
      remove: (code) => set((s) => ({ tests: s.tests.filter((x) => x.code !== code) })),
      clear: () => set({ tests: [] }),
    }),
    { name: 'kdc-portal-lab-cart', storage: createJSONStorage(() => sessionStorage), skipHydration: true, partialize: (s) => ({ tests: s.tests }) },
  ),
)

/** Loads the saved cart after the first render (keeps server and client HTML the same). */
export function useCartHydration() {
  useEffect(() => {
    void useLabCart.persist.rehydrate()
  }, [])
}

/** The booking page's address for a set of tests. */
export const bookHref = (codes: string[]) => `/my/lab-tests/book?tests=${codes.map(encodeURIComponent).join(',')}`
