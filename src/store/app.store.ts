'use client'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

interface AppState {
  /** Settings > Demo data: makes every service reject, to see error states. */
  simulateFailure: boolean
  setSimulateFailure: (v: boolean) => void
  sidebarCollapsed: boolean
  toggleSidebar: () => void
  /** Bumped by every write so badges can refresh. */
  dataVersion: number
  bumpData: () => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      simulateFailure: false,
      setSimulateFailure: (simulateFailure) => set({ simulateFailure }),
      sidebarCollapsed: false,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      dataVersion: 0,
      bumpData: () => set((s) => ({ dataVersion: s.dataVersion + 1 })),
    }),
    {
      name: 'kdc-admin-ui',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ simulateFailure: s.simulateFailure, sidebarCollapsed: s.sidebarCollapsed }),
    },
  ),
)
