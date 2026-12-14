import { api } from '@/lib/api/http'
import { listQuery } from '@/lib/api/list'
import type { ListParams, Paged } from '@/types'
import type { AdminReturnInput, FinanceProfile, GenerateResult, GstPurchases, GstSales, GstView, KpiComparison, PharmacyMoneySettings, PharmacyReturn, ReceiveLineInput, ReturnsPage, Settlement, SettlementCycle, SettlementOpenSummary } from '../pharmacy-money.types'

/** Wave 5 admin endpoints (docs/pharmacy-wave5-api.md). Live only: the demo has no invoices, batches or ledgers. */

const enc = encodeURIComponent

// ------------------------------------------------------------------ returns

const RET = '/admin/pharmacy/returns'

/** GET /admin/pharmacy/returns?status=&pharmacy=&q= (pharmacy.view): every pharmacy's returns, newest first, with queue counts. */
export function listReturns(params: ListParams): Promise<ReturnsPage> {
  return api.get<ReturnsPage>(RET, listQuery({ ...params, sort: undefined }))
}

export const getReturn = (code: string) => api.get<PharmacyReturn>(`${RET}/${enc(code)}`)
export const returnPhoto = (code: string, fileId: number) => api.file(`${RET}/${enc(code)}/photos/${fileId}/content`)
export const creditNotePdf = (code: string) => api.file(`${RET}/${enc(code)}/credit-note.pdf`)

/** POST /admin/pharmacy/orders/:code/returns (pharmacy.edit): opened on the patient's behalf; `overrideWindow` is audited. */
export const openReturn = (orderCode: string, input: AdminReturnInput) => api.post<PharmacyReturn>(`/admin/pharmacy/orders/${enc(orderCode)}/returns`, input)
export const approveReturn = (code: string, note?: string) => api.post<PharmacyReturn>(`${RET}/${enc(code)}/approve`, note ? { note } : {})
export const rejectReturn = (code: string, note: string) => api.post<PharmacyReturn>(`${RET}/${enc(code)}/reject`, { note })
/** approved → cancelled {note}: the packs never came back (nothing restocked or refunded). */
export const closeReturnNotReceived = (code: string, note: string) => api.post<PharmacyReturn>(`${RET}/${enc(code)}/not-received`, { note })
export const receiveReturn = (code: string, lines: ReceiveLineInput[]) => api.post<PharmacyReturn>(`${RET}/${enc(code)}/receive`, { lines })
/** Online: no body (queued to the original payment). Cash on delivery: the reference and who handed the cash back. */
export const refundReturn = (code: string, cash?: { reference: string; paidBy: 'kdc' | 'pharmacy' }) => api.post<PharmacyReturn>(`${RET}/${enc(code)}/refund`, cash ?? {})
export const uploadReturnPhoto = (file: File) => api.upload(file, 'return_evidence')

// ------------------------------------------------------------------ settlements

const ST = '/admin/pharmacy-settlements'

export function listSettlements(params: ListParams): Promise<Paged<Settlement>> {
  return api.get<Paged<Settlement>>(ST, listQuery({ ...params, sort: undefined }))
}
export const settlementSummary = () => api.get<SettlementOpenSummary>(`${ST}/summary`)
export const getSettlement = (code: string) => api.get<Settlement>(`${ST}/${enc(code)}`)
export const settlementPdf = (code: string) => api.file(`${ST}/${enc(code)}/statement.pdf`)
export const generateSettlements = (input: { pharmacyCode?: string; date?: string }) => api.post<GenerateResult>(`${ST}/generate`, input)
export const refreshSettlement = (code: string) => api.post<Settlement>(`${ST}/${enc(code)}/refresh`)
export const approveSettlement = (code: string) => api.post<Settlement>(`${ST}/${enc(code)}/approve`)
export const markSettlementPaid = (code: string, input: { utr?: string; paidOn?: string; note?: string }) => api.post<Settlement>(`${ST}/${enc(code)}/paid`, input)
export const voidSettlement = (code: string, reason: string) => api.post<Settlement>(`${ST}/${enc(code)}/void`, { reason })

export const getFinanceProfile = (pharmacyCode: string) => api.get<FinanceProfile>(`/admin/pharmacies/${enc(pharmacyCode)}/finance-profile`)
export const setFinanceProfile = (pharmacyCode: string, input: { settlementCycle?: SettlementCycle | null; tdsExempt?: boolean; tcsExempt?: boolean }) => api.put<FinanceProfile>(`/admin/pharmacies/${enc(pharmacyCode)}/finance-profile`, input)

/** The signed-in admin's user id (the maker-checker rule compares it with `createdBy`). */
export const myAdminId = () => api.get<{ id: number }>('/me').then((m) => m.id)

// ------------------------------------------------------------------ GST, KPIs

/** Active partner pharmacies for the finance pickers (reports.view; for admins without pharmacy.view). */
export const pharmacyOptions = () => api.get<{ code: string; name: string }[]>('/admin/pharmacy-reports/pharmacies')
export const gstSales = (pharmacy: string, month: string) => api.get<GstSales>('/admin/pharmacy-reports/gst/sales', { pharmacy, month })
export const gstPurchases = (pharmacy: string, month: string) => api.get<GstPurchases>('/admin/pharmacy-reports/gst/purchases', { pharmacy, month })
export const gstCsv = (kind: 'sales' | 'purchases', pharmacy: string, month: string, view: GstView) => api.file(`/admin/pharmacy-reports/gst/${kind}.csv`, { pharmacy, month, view })

export const pharmacyKpis = (from: string, to: string) => api.get<KpiComparison>('/admin/pharmacy-kpis', { from, to })

// ------------------------------------------------------------------ settings (Healthcare → pharmacyMoney)

export const getPharmacyMoneySettings = () => api.get<{ value: { pharmacyMoney: PharmacyMoneySettings } }>('/admin/settings/healthcare').then((s) => s.value.pharmacyMoney)
export const setPharmacyMoneySettings = (patch: Partial<PharmacyMoneySettings>) => api.patch('/admin/settings/healthcare', { pharmacyMoney: patch }).then(() => getPharmacyMoneySettings())

// ------------------------------------------------------------------ history (audit log; audit_logs.view)

export interface MoneyEvent {
  id: number
  createdAt: string
  action: string
  actorType: string
  actorName: string | null
  actorEmail: string | null
  actorUserId?: number | null
  changes?: Record<string, unknown> | null
}

/** The audit trail of one settlement or return, oldest first. */
export async function moneyHistory(entityType: 'pharmacy_settlement' | 'pharmacy_return', code: string): Promise<MoneyEvent[]> {
  const page = await api.get<Paged<MoneyEvent>>('/admin/audit-logs', { entityType, entityId: code, limit: 50 })
  return [...page.rows].reverse()
}

/** The partner's commission: its own rate, or the platform default (Healthcare → commissionPercent.pharmacy) when it has none. */
export async function partnerCommission(pharmacyCode: string): Promise<{ pct: number; isDefault: boolean }> {
  const p = await api.get<{ commissionPct: number | string | null }>(`/admin/pharmacies/${enc(pharmacyCode)}`)
  if (p.commissionPct !== null && p.commissionPct !== undefined) return { pct: Number(p.commissionPct), isDefault: false }
  const s = await api.get<{ value: { commissionPercent?: { pharmacy?: number } } }>('/admin/settings/healthcare').catch(() => null)
  return { pct: Number(s?.value.commissionPercent?.pharmacy ?? 0), isDefault: true }
}
