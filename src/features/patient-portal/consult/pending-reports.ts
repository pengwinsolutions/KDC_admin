import { create } from 'zustand'
import type { ReportChoice } from '@/services/portal/patient-consult'

/**
 * Reports chosen while booking, for that doctor and patient (`for`). They're uploaded once the
 * booking is confirmed, so an abandoned booking uploads nothing. In memory only: a reload starts over.
 */
export const usePendingReports = create<{ for: string; items: ReportChoice[]; sending: { code: string; done: number; total: number } | null }>()(() => ({ for: '', items: [], sending: null }))

export const pendingKey = (doctorCode?: string, memberId?: number | null) => `${doctorCode}:${memberId}`
export const addPendingReport = (key: string, r: ReportChoice) => usePendingReports.setState((s) => ({ for: key, items: [...(s.for === key ? s.items : []), r] }))
export const removePendingReport = (r: ReportChoice) => usePendingReports.setState((s) => ({ items: s.items.filter((x) => x !== r) }))
export const clearPendingReports = () => usePendingReports.setState({ for: '', items: [] })
