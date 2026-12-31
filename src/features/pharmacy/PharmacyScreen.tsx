'use client'
import { useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Ban, Bike, Building2, CheckCircle2, ChevronRight, Clock4, Eye, FileCheck2, KeyRound, Maximize2, PauseCircle, Pencil, Plus, ScrollText, Settings2, ShieldAlert, ShieldCheck, Store, TriangleAlert, Users, Warehouse, XCircle } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { KV, PageHeader, PersonCell, SectionTitle, StatRow, StatTile, StatusBadge, statusLabel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, dateTime, humanize, rupee, toDateInput } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { LIVE } from '@/lib/api/config'
import { CITIES } from '@/services/reference.service'
import { adminMarkNotCollected, adminRecordFailedDelivery, adminReturnToStore, advanceOrder, assignOrder, cancelOrder, getOrder, getPharmacy, getPharmacyStats, listOrders, listPharmacies, nextOrderStatus, opsOf, orderProofFile, rejectPrescription, resetDeliveryCode, updateOrderPrescriber, updatePharmacy, verifyPrescription } from '@/services/pharmacy.service'
import { FAILURE_REASONS, NOT_COLLECTED_REASONS, declineLabel, type FailureReason, type NotCollectedReason } from '@/services/portal/delivery'
import { confirmAction, openForm, type FieldValue } from '@/store/overlay.store'
import { can, managesPharmacies } from '@/store/session.store'
import type { Pharmacy, PharmacyOrder } from '@/types'
import { OrderLines } from './OrderLines'
import { AdminOrderChanges, AdminOrderDocuments, PrescriptionFiles } from './OrderSheetExtras'
// Wave 2: SLA, handed-back queue, attempts, proof, decline history (shared with the Partner portal).
import { CountTabs } from '../kdc-store/ui'
import { ActivityFeed } from '../pharmacy-portal/order-detail-parts'
import { CodeState, DeclineHistory, DeliveryAttempts, FleetChip, HandedBackChip, OrderStatusBadge, OrderTimeline, ProofPhoto, RiderLine, SlaChip, cashText, rxRecordItems } from '../pharmacy-portal/order-wave2'
import { canGiveToFleet, FleetAssignDialog, fleetActionLabel } from './FleetAssignDialog'
import { PARTNER_TABS, PartnerSheet, partnerHref, type PartnerTab } from './PartnerSheet'
// Wave 3: assignment with the store rules (refusals, override), partner store status.
import { AssignDialog } from './AssignDialog'
import { PatientMobileReveal } from './PatientMobileReveal'
import { Chip } from './partner/shared'
import { PartnerStatusBadge, isOnboardingStatus, partnerStatusLabel } from './partner/OnboardingReview'
import { OnboardPharmacyDialog } from './OnboardPharmacyDialog'
import { CredentialsDialog } from './StaffManager'
import { Dialog } from '@/components/ui/dialog'
import type { OnboardResult } from '@/services/pharmacy.service'
import type { AdminPharmacyOrder, PartnerPharmacy } from '@/services/pharmacy.service'

const orderFilters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: opts(['pending_payment', 'placed', 'confirmed', 'packed', 'out_for_delivery', 'delivery_failed', 'delivered', 'cancelled', 'returned']) },
  { key: 'rx', label: 'Prescription', options: [{ value: 'pending', label: 'Needs verification' }, { value: 'required', label: 'Rx required' }, { value: 'none', label: 'No Rx needed' }] },
]
const PARTNER_STATUSES = ['onboarding', 'in_review', 'active', 'inactive'] as const
const statusFilter: FilterDef = { key: 'status', label: 'Statuses', options: PARTNER_STATUSES.map((s) => ({ value: s, label: partnerStatusLabel(s) })) }
const cityFilter: FilterDef = { key: 'city', label: 'Cities', options: plainOpts(CITIES.map((c) => c.city)) }
const partnerFilters: FilterDef[] = [statusFilter, cityFilter]

/** The partner list's quick filters (?pstatus=): all, or one status. "In review" is the reviewers' queue. */
type PartnerQueue = '' | (typeof PARTNER_STATUSES)[number]
const PARTNER_QUEUE_LABEL: Record<PartnerQueue, string> = { '': 'All partners', in_review: 'In review', onboarding: 'Onboarding', active: 'Active', inactive: 'Inactive' }
/** How many partners have a status (the list's total), for the quick filters' counts. */
const countWithStatus = (status: string) => listPharmacies({ page: 1, pageSize: 1, filters: { status } }).then((r) => r.total)
const editHref = (code: string) => `/pharmacy/partners/${encodeURIComponent(code)}/edit`
// Mirror the server's CANCELLABLE and ACTIVE (orders.service.ts): an unpaid order can be cancelled; only an active one can have its Rx reviewed.
const canCancel = (o: PharmacyOrder) => ['pending_payment', 'placed', 'confirmed', 'packed'].includes(o.status)
const RX_REVIEWABLE: string[] = ['placed', 'confirmed', 'packed', 'out_for_delivery', 'delivery_failed']

type Queue = '' | 'unassigned' | 'handed_back' | 'late' | 'delivery_failed'
const QUEUE_LABEL: Record<Queue, string> = { '': 'All orders', unassigned: 'Unassigned', handed_back: 'Handed back', late: 'Late', delivery_failed: 'Delivery failed' }

/** The order's detail (HSN, GST, reserved batches, declines, attempts); the list row until it loads. */
function useOrderDetail(order: PharmacyOrder, tick: number) {
  const fetchDetail = useCallback(() => getOrder(order.id), [order.id])
  // Reloads after an assign or a step (pharmacy or status changes): the reservation moves with it.
  return useResource(fetchDetail, `${order.id}:${order.pharmacyId}:${order.status}:${tick}`)
}

function OrderItems({ order, detail }: { order: PharmacyOrder; detail: ReturnType<typeof useOrderDetail> }) {
  return (
    <>
      <OrderLines lines={detail.data?.lines ?? order.lines} loadingDetail={detail.loading} />
      {detail.error ? <p className="mt-1 text-caption text-ink-400">Couldn’t load tax and batch details: {detail.error}</p> : null}
    </>
  )
}

function AdminProof({ code, fileId }: { code: string; fileId: number }) {
  const load = useCallback(() => orderProofFile(code, fileId), [code, fileId])
  return <ProofPhoto load={load} />
}

/** Wave 2 read-outs in the order sheet: SLA and progress, delivery attempts and proof, decline history, the prescription record. */
function OrderOpsSections({ order, detail, onPrescriber }: { order: PharmacyOrder; detail: ReturnType<typeof useOrderDetail>; onPrescriber?: () => void }) {
  const full = detail.data ?? order
  const ops = opsOf(full)
  const proofId = ops?.delivery.proofFileId ?? null
  if (!ops || ops.legacy) return null
  return (
    <>
      {ops.handedBackAt || ops.declines.length ? (
        <>
          <SectionTitle>Handed back</SectionTitle>
          {ops.handedBackAt ? <p className="mb-2 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">Waiting for a pharmacy since {dateTime(ops.handedBackAt)}. Assign it to another partner.</p> : null}
          {detail.data ? <DeclineHistory declines={ops.declines} /> : <p className="text-caption text-ink-400">Loading the decline history…</p>}
        </>
      ) : null}
      <SectionTitle>Progress</SectionTitle>
      {ops.sla?.late ? <p className="mb-2 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Late: {ops.sla.lateLabel ?? 'past its deadline'}.</p> : null}
      <OrderTimeline order={{ ...full, ops }} />
      {ops.delivery.attempts || full.status === 'out_for_delivery' ? (
        <>
          <SectionTitle>Delivery</SectionTitle>
          <div className="space-y-3">
            <CodeState ops={ops} status={full.status} admin />
            {detail.data ? <DeliveryAttempts attempts={ops.deliveryAttempts} /> : null}
            {ops.delivery.deliveredTo ? <KV items={[['Handed to', ops.delivery.deliveredTo]]} /> : null}
            {ops.riderKind === 'fleet' && full.status !== 'delivered' ? <p className="text-caption text-ink-500">A KDC+ delivery agent has this order: they record the delivery (or a failed attempt) in the KDC+ Agent app.{full.status === 'delivery_failed' ? ' The pharmacy records the return when the parcel is back.' : ''}</p> : null}
            {ops.cash ? <KV items={[['Cash collected', cashText(ops, 'with the rider') ?? '—']]} /> : null}
            {proofId ? (
              <div>
                <p className="mb-1 text-caption text-ink-400">Proof of delivery</p>
                <AdminProof code={order.id} fileId={proofId} />
              </div>
            ) : null}
          </div>
        </>
      ) : null}
      {full.rxRequired ? (
        <>
          <div className="flex items-center justify-between">
            <SectionTitle>Prescription record</SectionTitle>
            {onPrescriber ? <Button variant="ghost" size="sm" className="mt-3" onClick={onPrescriber}><Pencil />Prescriber</Button> : null}
          </div>
          <KV items={rxRecordItems(ops)} />
        </>
      ) : null}
    </>
  )
}

/** The order's status history with who and why (e.g. "Assigned by KDC+ to …"), as the partner sees it, newest first. */
function OrderActivity({ detail }: { detail: ReturnType<typeof useOrderDetail> }) {
  const history = (detail.data as Partial<AdminPharmacyOrder> | null)?.history ?? []
  if (!history.length) return null
  return (
    <>
      <SectionTitle>Activity</SectionTitle>
      <ActivityFeed history={history} />
    </>
  )
}

/** The sheet's detail-backed sections (one detail fetch for items and the Wave 2 read-outs). */
function SelectedDetail({ order, tick, onPrescriber }: { order: PharmacyOrder; tick: number; onPrescriber?: () => void }) {
  const detail = useOrderDetail(order, tick)
  return (
    <>
      <PrescriptionFiles order={detail.data ?? order} loading={detail.loading} />
      <OrderOpsSections order={order} detail={detail} onPrescriber={onPrescriber} />
      <SectionTitle>Items</SectionTitle>
      <OrderItems order={order} detail={detail} />
      {LIVE ? <AdminOrderChanges order={order} /> : null}
      {LIVE ? <AdminOrderDocuments order={order} /> : null}
      <OrderActivity detail={detail} />
    </>
  )
}

/** Live orders: how the patient pays and whether it is settled ("Online · Paid · Wallet · Jio", "Cash on delivery · Unpaid"). */
const paymentText = (o: PharmacyOrder) => {
  const { paymentMethod, paymentStatus, paidVia } = o as Partial<AdminPharmacyOrder>
  if (!paymentMethod && !paymentStatus) return null
  const how = paymentMethod === 'cod' ? 'Cash on delivery' : paymentMethod ? 'Online' : null
  return [how, paymentStatus ? humanize(paymentStatus) : null, paidVia !== how ? paidVia : null].filter(Boolean).join(' · ')
}

export function PharmacyScreen() {
  const [selected, setSelected] = useState<PharmacyOrder | null>(null)
  const [partner, setPartnerState] = useState<Pharmacy | null>(null)
  const [partnerTab, setPartnerTab] = useState<PartnerTab | undefined>(undefined)
  /** Opens a partner's sheet (on `tab`, else Details). */
  const setPartner = (p: Pharmacy | null, t?: PartnerTab) => {
    setPartnerTab(t)
    setPartnerState(p)
  }
  const [fleetFor, setFleetFor] = useState<PharmacyOrder | null>(null)
  // "Onboard a pharmacy": the short form, then the owner's one-time sign-in details, then the new partner's sheet.
  const [onboarding, setOnboarding] = useState(false)
  const [onboarded, setOnboarded] = useState<OnboardResult | null>(null)
  const [assignFor, setAssignFor] = useState<PharmacyOrder | null>(null)
  const router = useRouter()
  const params = useSearchParams()
  const tab = params.get('tab') === 'partners' ? 'partners' : 'orders'
  const setTab = (t: string) => router.replace(t === 'partners' ? '/pharmacy?tab=partners' : '/pharmacy', { scroll: false })
  const openCode = params.get('open')
  const ptab = params.get('ptab')
  const openTab = PARTNER_TABS.includes(ptab as PartnerTab) ? (ptab as PartnerTab) : undefined
  // A partner just added (&new=1): its Documents tab asks for the licences next.
  const justAdded = params.get('new') === '1' && Boolean(openCode) && partner?.id === openCode
  // After saving on the partner page (?tab=partners&open=<code>[&ptab=<tab>]), show that partner's sheet.
  useEffect(() => {
    if (!openCode) return
    let alive = true
    getPharmacy(openCode).then((p) => alive && (setPartnerTab(openTab), setPartnerState(p)), () => undefined)
    return () => {
      alive = false
    }
  }, [openCode, openTab])
  const closePartner = () => {
    setPartner(null)
    if (openCode) router.replace('/pharmacy?tab=partners', { scroll: false })
  }
  // ?order=<code> opens that order's sheet (links from the notification inbox).
  const orderCode = params.get('order')
  useEffect(() => {
    if (!orderCode) return
    let alive = true
    getOrder(orderCode).then((o) => alive && setSelected(o), () => undefined)
    return () => {
      alive = false
    }
  }, [orderCode])
  const [signal, reload] = useReloader()
  const stats = useResource(getPharmacyStats, String(signal))
  // ?pstatus=in_review|onboarding|active|inactive: the partner list's quick filter; counts for the two onboarding stages.
  const pstatusParam = params.get('pstatus')
  const pqueue: PartnerQueue = (PARTNER_STATUSES as readonly string[]).includes(pstatusParam ?? '') ? (pstatusParam as PartnerQueue) : ''
  const setPqueue = (q: PartnerQueue) => router.replace(q ? `/pharmacy?tab=partners&pstatus=${q}` : '/pharmacy?tab=partners', { scroll: false })
  const fetchPartnerCounts = useCallback(() => (tab === 'partners' ? Promise.all([countWithStatus('in_review'), countWithStatus('onboarding')]).then(([inReview, onboarding]) => ({ inReview, onboarding })) : Promise.resolve(null)), [tab])
  const partnerCounts = useResource(fetchPartnerCounts, `${tab}:${signal}`, { keepOnError: true })
  // ?queue=handed_back|late: the Wave 2 queues (counts from the stats).
  const queueParam = params.get('queue')
  // unassigned: placed or confirmed orders no pharmacy has yet (new or handed back), waiting to be assigned.
  const queue: Queue = queueParam === 'unassigned' || queueParam === 'handed_back' || queueParam === 'late' || queueParam === 'delivery_failed' ? queueParam : ''
  const setQueue = (q: Queue) => router.replace(q ? `/pharmacy?queue=${q}` : '/pharmacy', { scroll: false })
  // Bumped after a sheet action, so its detail reloads.
  const [tick, setTick] = useState(0)
  const refresh = () => {
    reload()
    setSelected(null)
  }

  const moved = (r: PharmacyOrder) => `Order moved to ${statusLabel(r.status).toLowerCase()}`
  const advance = async (o: PharmacyOrder) => {
    const next = nextOrderStatus(o.status)
    // Live: the server needs the partner pharmacy to confirm, and the rider to send out.
    if (LIVE && next === 'confirmed' && !o.pharmacyId) {
      const partners = await listPharmacies({ page: 1, pageSize: 100, filters: { status: 'active' } }).catch(() => null)
      return openForm<{ pharmacyCode: string }>({
        title: `Confirm ${o.id}`,
        description: 'Choose the partner pharmacy that will pack this order.',
        fields: [{ name: 'pharmacyCode', label: 'Pharmacy', type: 'select', required: true, full: true, options: (partners?.rows ?? []).map((p) => ({ value: p.id, label: [p.name, p.city].filter(Boolean).join(', ') })) }],
        submitLabel: 'Confirm order',
        onSubmit: async (v) => { await act(() => advanceOrder(o.id, { pharmacyCode: v.pharmacyCode }), moved); refresh() },
      })
    }
    if (LIVE && next === 'out_for_delivery') {
      return openForm<{ riderName: string; riderMobile: string }>({
        title: `Send ${o.id} out for delivery`,
        fields: [
          { name: 'riderName', label: 'Rider name', required: true },
          { name: 'riderMobile', label: 'Rider mobile', type: 'tel', required: true, placeholder: '98765 43210' },
        ],
        submitLabel: 'Out for delivery',
        onSubmit: async (v) => { await act(() => advanceOrder(o.id, { riderName: v.riderName, riderMobile: v.riderMobile.replace(/\D/g, '').slice(-10) }), moved); refresh() },
      })
    }
    // The parcel is handed over only against the patient's delivery code (in their KDC+ app and SMS).
    if (LIVE && next === 'delivered') {
      return openForm<{ otp: string }>({
        title: `Deliver ${o.id}`,
        description: `Ask ${o.patientName || 'the patient'} for the 4-digit delivery code shown in their KDC+ app (also sent by SMS). After 5 wrong codes it locks; reset it to send the patient a new one.`,
        fields: [
          {
            name: 'otp',
            label: 'Delivery code',
            type: 'tel',
            required: true,
            full: true,
            placeholder: '4-digit code',
            validate: (v) => (/^\d{4}$/.test(String(v).replace(/\s/g, '')) ? undefined : 'Enter the 4-digit code from the patient’s KDC+ app or SMS.'),
          },
        ],
        submitLabel: 'Mark delivered',
        onSubmit: async (v) => { await act(() => advanceOrder(o.id, { otp: v.otp.replace(/\s/g, '') }), moved); refresh() },
      })
    }
    return fire(() => advanceOrder(o.id), moved, refresh)
  }
  // What the routes need (admin pharmacy controller): assign, advance, cancel, reset code → pharmacy.edit; Rx verify and prescriber → pharmacy.approve; the fleet picker also lists agents (agents.view).
  const canEdit = can('pharmacy.edit')
  const canApprove = can('pharmacy.approve')
  const canFleet = LIVE && canEdit && can('agents.view')
  const canAssign = (o: PharmacyOrder) => canEdit && ['placed', 'confirmed', 'packed'].includes(o.status)
  const assign = async (o: PharmacyOrder) => {
    // Live (Wave 3): every pharmacy with its stock and store-rule refusals; the detail brings the declines.
    if (LIVE) return setAssignFor((await getOrder(o.id).catch(() => null)) ?? o)
    const [partners, detail] = await Promise.all([listPharmacies({ page: 1, pageSize: 100, filters: { status: 'active' } }).catch(() => null), LIVE ? getOrder(o.id).catch(() => null) : Promise.resolve(null)])
    // Pharmacies that already handed it back are marked (and listed last).
    const declines = (detail && opsOf(detail)?.declines) || []
    const declined = new Map(declines.map((d) => [d.pharmacy?.code ?? '', d]))
    const last = declines[declines.length - 1]
    const handedBack = Boolean(detail && opsOf(detail)?.handedBackAt)
    openForm<{ pharmacyCode: string }>({
      title: handedBack ? `Reassign ${o.id}` : o.pharmacyId ? `Reassign ${o.id}` : `Assign ${o.id} to a pharmacy`,
      description: `${handedBack && last ? `${last.pharmacy?.name ?? 'The pharmacy'} handed it back: ${declineLabel(last.reasonCode)}${last.note ? ` (“${last.note}”)` : ''}. ` : ''}The pharmacy must have enough sellable stock: it is reserved from its batches, earliest expiry first (reassigning releases the old reservation). Its accept clock starts afresh. The pharmacy moves the order along from its portal; its status doesn’t change.`,
      fields: [{ name: 'pharmacyCode', label: 'Pharmacy', type: 'select', required: true, full: true, options: [...(partners?.rows ?? [])].sort((a, b) => Number(declined.has(a.id)) - Number(declined.has(b.id))).map((p) => ({ value: p.id, label: `${[p.name, p.city].filter(Boolean).join(', ')}${declined.has(p.id) ? ` · declined (${declineLabel(declined.get(p.id)!.reasonCode).toLowerCase()})` : ''}` })) }],
      initial: { pharmacyCode: o.pharmacyId || undefined },
      submitLabel: 'Assign',
      onSubmit: async (v) => {
        const updated = await act(() => assignOrder(o.id, v.pharmacyCode), (r) => `Assigned to ${r.pharmacyName}`)
        reload()
        setTick((t) => t + 1)
        setSelected((cur) => (cur && cur.id === updated.id ? updated : cur))
      },
    })
  }
  /** A clinical sign-off: the medicines will be dispensed against it. */
  const verify = (o: PharmacyOrder) =>
    confirmAction({
      title: `Verify the prescription for ${o.id}?`,
      description: 'Confirm you have checked the prescription shown in the order against the medicines ordered. The order can then be dispensed.',
      confirmLabel: 'Verify prescription',
      onConfirm: async () => { await act(() => verifyPrescription(o.id), 'Prescription verified'); refresh() },
    })
  /** Rejecting cancels the order (refunded if paid online); the note is what the patient is told. */
  const reject = (o: PharmacyOrder) =>
    openForm<{ note: string }>({
      title: `Reject the prescription for ${o.id}?`,
      description: `The order is cancelled and the stock released. If ${o.patientName} paid online, ${rupee(o.total)} is refunded. The patient sees your note.`,
      fields: [{ name: 'note', label: 'Why it can’t be accepted', type: 'textarea', required: true, full: true, placeholder: 'e.g. The prescription is unreadable, or doesn’t list these medicines.', validate: (v) => (String(v).trim().length > 255 ? 'Up to 255 characters.' : undefined) }],
      submitLabel: 'Reject and cancel order',
      onSubmit: async (v) => { await act(() => rejectPrescription(o.id, v.note), 'Prescription rejected; order cancelled'); refresh() },
    })
  const canReview = (o: PharmacyOrder) => canApprove && o.rxRequired && !o.rxVerified && RX_REVIEWABLE.includes(o.status)
  const cancel = (o: PharmacyOrder) =>
    confirmAction({ title: `Cancel ${o.id}?`, description: `The stock is released. If ${o.patientName} paid online, ${rupee(o.total)} is refunded to the original payment method; a cash-on-delivery order isn’t charged.`, confirmLabel: 'Cancel order', destructive: true, reason: { label: 'Reason', options: plainOpts(['Patient cancelled', 'Medicine out of stock', 'Prescription not valid', 'Delivery not serviceable']) }, onConfirm: async (reason) => { await act(() => cancelOrder(o.id, reason), 'Order cancelled'); refresh() } })

  /** The patient gets a new code; wrong tries go back to 0. */
  const resetCode = (o: PharmacyOrder) =>
    confirmAction({
      title: `Reset the delivery code for ${o.id}?`,
      description: `${o.patientName} is sent a new 4-digit code and the old one stops working. The rider’s wrong tries go back to 0.`,
      confirmLabel: 'Reset and send new code',
      onConfirm: async () => {
        const updated = await act(() => resetDeliveryCode(o.id), 'New delivery code sent to the patient')
        reload()
        setTick((t) => t + 1)
        setSelected((cur) => (cur && cur.id === updated.id ? updated : cur))
      },
    })
  const prescriber = (o: PharmacyOrder) => {
    const r = opsOf(o)?.rxRecord
    openForm<{ prescriberName: string; prescriberRegNo: string; rxDate: string }>({
      title: 'Prescriber details',
      description: `As written on the prescription for ${o.id}. Changes are audited.`,
      fields: [
        { name: 'prescriberName', label: 'Prescriber name', placeholder: 'Dr. …', full: true },
        { name: 'prescriberRegNo', label: 'Prescriber reg. no.' },
        { name: 'rxDate', label: 'Prescription date', type: 'date', validate: (v) => (v && String(v) > toDateInput(new Date().toISOString()) ? 'Can’t be in the future.' : undefined) },
      ],
      initial: { prescriberName: r?.prescriberName ?? '', prescriberRegNo: r?.prescriberRegNo ?? '', rxDate: r?.rxDate ?? '' },
      submitLabel: 'Save',
      onSubmit: async (v) => {
        const body: Record<string, string | null> = {}
        for (const k of ['prescriberName', 'prescriberRegNo', 'rxDate'] as const) {
          if (v[k]) body[k] = v[k]
          else if (r?.[k]) body[k] = null
        }
        if (!Object.keys(body).length) return
        const updated = await act(() => updateOrderPrescriber(o.id, body), 'Prescriber details saved')
        setTick((t) => t + 1)
        setSelected((cur) => (cur && cur.id === updated.id ? updated : cur))
      },
    })
  }
  const codeLocked = (o: PharmacyOrder) => Boolean(opsOf(o)?.delivery.codeLocked)
  const noteRule = (required: boolean) => (v: FieldValue) => {
    const t = String(v ?? '').trim()
    if (!t) return required ? 'Add a short note.' : undefined
    return t.length < 3 ? 'At least 3 characters.' : t.length > 255 ? 'At most 255 characters.' : undefined
  }
  const updatedOrder = (updated: AdminPharmacyOrder) => {
    reload()
    setTick((t) => t + 1)
    setSelected((cur) => (cur && cur.id === updated.id ? updated : cur))
  }
  /**
   * KDC+ records the failed delivery itself: for an order whose pharmacy can't (e.g. it was deactivated).
   * Normally the pharmacy, or the KDC+ agent, records it.
   */
  const recordFailed = (o: PharmacyOrder) =>
    openForm<{ reason: FailureReason; note: string }>({
      title: `Record a failed delivery for ${o.id}?`,
      description: `Normally the pharmacy${opsOf(o)?.riderKind === 'fleet' ? ' or the KDC+ delivery agent' : ''} records this; use it when they can’t (for example, the pharmacy was deactivated). The delivery code stops working and ${o.patientName} is told. Then return it to the store, or send it out with a KDC+ agent.`,
      fields: [
        { name: 'reason', label: 'What happened?', type: 'select', required: true, full: true, options: FAILURE_REASONS },
        { name: 'note', label: 'Note', type: 'textarea', full: true, validate: (v, all) => noteRule(all.reason === 'other')(v) },
      ],
      submitLabel: 'Record failed delivery',
      onSubmit: async (v) => updatedOrder(await act(() => adminRecordFailedDelivery(o.id, v.reason, v.note), 'Failed delivery recorded')),
    })
  const isPickup = (o: PharmacyOrder) => (o as Partial<AdminPharmacyOrder>).fulfilment === 'pickup'
  /** A pickup order the patient never collected: cancelled, stock back on the pharmacy's shelf, an online payment refunded. */
  const notCollected = (o: PharmacyOrder) =>
    openForm<{ reason: NotCollectedReason; note: string }>({
      title: `${o.id} wasn’t collected?`,
      description: `The order is cancelled and its medicines go back on ${o.pharmacyName}’s shelf. ${(o as Partial<AdminPharmacyOrder>).paymentStatus === 'paid' ? `${o.patientName}’s online payment of ${rupee(o.total)} is refunded in full.` : 'Nothing was paid, so there is nothing to refund.'} The patient is told. This can’t be undone.`,
      fields: [
        { name: 'reason', label: 'What happened?', type: 'select', required: true, full: true, options: NOT_COLLECTED_REASONS },
        { name: 'note', label: 'Note (optional)', type: 'textarea', full: true, validate: noteRule(false) },
      ],
      submitLabel: 'Mark not collected',
      onSubmit: async (v) => updatedOrder(await act(() => adminMarkNotCollected(o.id, v.reason, v.note), 'Marked not collected')),
    })
  /** Closes a failed delivery: stock back on the pharmacy's shelf, the order returned, an online payment refunded. */
  const returnToStore = (o: PharmacyOrder) => {
    const cod = (o as Partial<AdminPharmacyOrder>).paymentMethod === 'cod'
    openForm<{ note: string }>({
      title: `Return ${o.id} to the store?`,
      description: [
        `The packed medicines go back into ${o.pharmacyName}’s batches as sellable stock, and the order is closed as returned.`,
        cod ? 'Cash on delivery: nothing was collected, so there is nothing to refund.' : `${o.patientName}’s online payment of ${rupee(o.total)} is refunded in full.`,
        'The patient is told. This can’t be undone.',
      ].join(' '),
      fields: [{ name: 'note', label: 'Note (optional)', type: 'textarea', full: true, validate: noteRule(false) }],
      submitLabel: 'Return to store',
      onSubmit: async (v) => updatedOrder(await act(() => adminReturnToStore(o.id, v.note), 'Order returned to the store')),
    })
  }

  const orderColumns: Column<PharmacyOrder>[] = [
    { key: 'id', header: 'Order', cell: (o) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{o.id}</span>, csv: (o) => o.id },
    { key: 'patientName', header: 'Patient', cell: (o) => <PersonCell name={o.patientName} />, csv: (o) => o.patientName },
    { key: 'pharmacyName', header: 'Pharmacy', hideBelow: 'lg', cell: (o) => (opsOf(o)?.handedBackAt ? <HandedBackChip at={opsOf(o)!.handedBackAt} /> : <span className="line-clamp-1">{o.pharmacyName}</span>), csv: (o) => (opsOf(o)?.handedBackAt ? 'Handed back' : o.pharmacyName) },
    { key: 'itemCount', header: 'Items', align: 'right', hideBelow: 'md', cell: (o) => o.itemCount, csv: (o) => o.itemCount },
    { key: 'total', header: 'Total', sortable: true, align: 'right', cell: (o) => rupee(o.total), csv: (o) => o.total },
    { key: 'placedAt', header: 'Placed', sortable: true, hideBelow: 'md', cell: (o) => <span className="whitespace-nowrap">{dateTime(o.placedAt)}</span>, csv: (o) => dateTime(o.placedAt) },
    { key: 'rx', header: 'Rx', hideBelow: 'xl', cell: (o) => (!o.rxRequired ? <span className="text-ink-300">—</span> : <StatusBadge label={o.rxVerified ? 'Verified' : 'Verify'} tone={o.rxVerified ? 'success' : 'pending'} />), csv: (o) => (o.rxRequired ? (o.rxVerified ? 'Verified' : 'Pending') : 'Not needed') },
    {
      key: 'status',
      header: 'Status',
      cell: (o) => {
        const ops = opsOf(o)
        return (
          <span className="flex flex-wrap items-center gap-1">
            <OrderStatusBadge status={o.status} />
            {ops ? <SlaChip order={{ status: o.status, ops }} /> : null}
            {ops?.delivery.codeLocked ? <StatusBadge label="Code locked" tone="danger" /> : null}
            {ops?.riderKind === 'fleet' && ['out_for_delivery', 'delivery_failed'].includes(o.status) ? <FleetChip /> : null}
          </span>
        )
      },
      csv: (o) => o.status,
    },
  ]

  const orderActions = (o: PharmacyOrder): RowAction[] => {
    const next = o.rxRequired && !o.rxVerified ? null : nextOrderStatus(o.status) // the server won't move it on before the prescription is verified
    return [
      { label: 'View order', icon: Eye, onSelect: () => setSelected(o) },
      ...(canAssign(o) ? [{ label: o.pharmacyId || opsOf(o)?.handedBackAt ? 'Reassign pharmacy' : 'Assign to pharmacy', icon: Store, onSelect: () => void assign(o) }] : []),
      ...(canFleet && canGiveToFleet(o) ? [{ label: fleetActionLabel(o), icon: Bike, onSelect: () => setFleetFor(o) }] : []),
      ...(LIVE && canEdit && o.status === 'out_for_delivery' ? [{ label: codeLocked(o) ? 'Reset locked delivery code' : 'Reset delivery code', icon: KeyRound, onSelect: () => resetCode(o) }] : []),
      // Verifying needs the prescription in view: it opens the order sheet, which shows the files.
      ...(canReview(o) ? [{ label: 'Review prescription', icon: FileCheck2, onSelect: () => setSelected(o) }] : []),
      ...(canEdit && next ? [{ label: `Move to ${statusLabel(next).toLowerCase()}`, icon: ChevronRight, onSelect: () => advance(o) }] : []),
      ...(canEdit && canCancel(o) ? [{ label: 'Cancel order', icon: Ban, destructive: true, onSelect: () => cancel(o) }] : []),
    ]
  }

  const partnerColumns: Column<Pharmacy>[] = [
    { key: 'name', header: 'Store', sortable: true, cell: (p) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{p.name}</div><div className="tnum truncate text-caption text-ink-400">{p.licence || (isOnboardingStatus(p.status) ? 'Licence not entered yet' : '—')}</div></div>, csv: (p) => p.name },
    { key: 'city', header: 'City', sortable: true, hideBelow: 'md', cell: (p) => p.city || <span className="text-ink-300">—</span>, csv: (p) => p.city },
    { key: 'gstin', header: 'GSTIN', hideBelow: 'xl', cell: (p) => <span className="tnum text-ink-500">{p.gstin || '—'}</span>, csv: (p) => p.gstin },
    { key: 'phone', header: 'Phone', hideBelow: 'lg', cell: (p) => <span className="tnum whitespace-nowrap">{p.phone || '—'}</span>, csv: (p) => p.phone },
    { key: 'coverageKm', header: 'Coverage', sortable: true, align: 'right', hideBelow: 'lg', cell: (p) => (p.coverageKm ? `${p.coverageKm} km` : '—'), csv: (p) => p.coverageKm },
    { key: 'commissionPct', header: 'Comm.', sortable: true, align: 'right', cell: (p) => ((p as PartnerPharmacy).commissionDefault ? <span className="text-ink-400">Default</span> : `${p.commissionPct}%`), csv: (p) => ((p as PartnerPharmacy).commissionDefault ? 'Default' : p.commissionPct) },
    { key: 'rating', header: 'Rating', sortable: true, align: 'right', hideBelow: 'md', cell: (p) => p.rating.toFixed(1), csv: (p) => p.rating },
    { key: 'status', header: 'Status', sortable: true, cell: (p) => <PartnerStatusCell p={p} />, csv: (p) => p.status },
  ]

  const partnerActions = (p: Pharmacy): RowAction[] => [
    { label: isOnboardingStatus(p.status) ? 'Review onboarding' : 'Details & staff', icon: isOnboardingStatus(p.status) ? FileCheck2 : Users, onSelect: () => setPartner(p) },
    { label: 'Open full page', icon: Maximize2, onSelect: () => router.push(partnerHref(p.id)) },
    ...(LIVE ? [{ label: 'Store settings', icon: Settings2, onSelect: () => router.push(`${partnerHref(p.id)}?tab=settings`) }, { label: 'Documents & compliance', icon: ShieldCheck, onSelect: () => setPartner(p, 'compliance') }] : []),
    ...(canEdit ? [
    { label: 'Edit partner', icon: Pencil, onSelect: () => router.push(editHref(p.id)) },
    // Onboarding partners go live by approval (the review panel), not by switching them on here.
    ...(isOnboardingStatus(p.status) || !managesPharmacies() ? [] : [p.status === 'active'
      ? { label: 'Deactivate', icon: Store, onSelect: () => confirmAction({ title: `Deactivate ${p.name}?`, description: 'The partner stops receiving new orders until activated again.', confirmLabel: 'Deactivate', destructive: true, onConfirm: async () => { await act(() => updatePharmacy(p.id, { status: 'inactive' }), 'Partner deactivated'); reload() } }) }
      : { label: 'Activate', icon: Store, onSelect: () => fire(() => updatePharmacy(p.id, { status: 'active' }), 'Partner updated', reload) }]),
    ] : []),
  ]

  const s = stats.data
  const next = selected && !(selected.rxRequired && !selected.rxVerified) ? nextOrderStatus(selected.status) : null
  return (
    <>
      <PageHeader title="Pharmacy" description="Medicine orders and partner stores." actions={canEdit ? <Button variant="secondary" onClick={() => setOnboarding(true)}><Plus />Onboard a pharmacy</Button> : null} />
      <StatRow loading={!s}>
        {s ? (
          <>
            <StatTile label="Active orders" value={count(s.active)} icon={Clock4} />
            <StatTile label="Prescriptions to verify" value={count(s.rxPending)} icon={ScrollText} />
            <StatTile label="Delivered" value={count(s.delivered)} icon={CheckCircle2} />
            <StatTile label="Active partners" value={count(s.partners)} icon={Building2} />
          </>
        ) : null}
      </StatRow>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="orders">Orders</TabsTrigger>
          <TabsTrigger value="partners">Partner pharmacies</TabsTrigger>
        </TabsList>
        <TabsContent value="orders">
          {LIVE ? (
            <CountTabs<Queue>
              label="Order queue"
              value={queue}
              onChange={setQueue}
              tabs={(['', 'unassigned', 'handed_back', 'late', 'delivery_failed'] as Queue[]).map((q) => ({ key: q, label: QUEUE_LABEL[q], count: q === 'unassigned' ? (s?.unassigned ?? null) : q === 'handed_back' ? (s?.handedBack ?? null) : q === 'late' ? (s?.late ?? null) : undefined, tone: q === 'unassigned' ? ('warn' as const) : q ? ('alert' as const) : undefined }))}
            />
          ) : null}
          <DataTable key={queue} fixedFilters={queue ? { queue } : undefined} fetcher={listOrders} columns={orderColumns} rowKey={(o) => o.id} filters={orderFilters} searchPlaceholder="Search order, patient, pharmacy" onRowClick={setSelected} actions={orderActions} reloadSignal={signal} defaultSort={{ key: 'placedAt', dir: 'desc' }} exportName="kdc-pharmacy-orders" emptyTitle={queue === 'handed_back' ? 'No handed-back orders' : queue === 'late' ? 'No late orders' : queue === 'delivery_failed' ? 'No failed deliveries' : 'No orders'} emptyBody={queue === 'handed_back' ? 'Orders a pharmacy declines wait here for you to reassign.' : queue === 'late' ? 'Orders past their accept or pack deadline appear here.' : queue === 'delivery_failed' ? 'Orders whose delivery attempt failed wait here to go out again or back to the store.' : undefined} />
        </TabsContent>
        <TabsContent value="partners">
          <CountTabs<PartnerQueue>
            label="Partner status"
            value={pqueue}
            onChange={setPqueue}
            tabs={(['', 'in_review', 'onboarding', 'active', 'inactive'] as PartnerQueue[]).map((q) => ({ key: q, label: PARTNER_QUEUE_LABEL[q], count: q === 'in_review' ? (partnerCounts.data?.inReview ?? null) : q === 'onboarding' ? (partnerCounts.data?.onboarding ?? null) : undefined, tone: q === 'in_review' ? ('warn' as const) : undefined }))}
          />
          <DataTable key={pqueue} fixedFilters={pqueue ? { status: pqueue } : undefined} fetcher={listPharmacies} columns={partnerColumns} rowKey={(p) => p.id} filters={pqueue ? [cityFilter] : partnerFilters} onRowClick={(p) => setPartner(p)} searchPlaceholder="Search store, city, licence" actions={partnerActions} reloadSignal={signal} defaultSort={{ key: 'name', dir: 'asc' }} exportName="kdc-pharmacy-partners" emptyTitle={pqueue === 'in_review' ? 'Nothing to review' : pqueue === 'onboarding' ? 'No pharmacies onboarding' : 'No partners yet'} emptyBody={pqueue === 'in_review' ? 'Pharmacies that submit their details and documents wait here for KDC+ to approve them.' : !pqueue && canEdit ? 'Onboard a pharmacy: create its owner’s login, and they fill in the rest.' : undefined} />
        </TabsContent>
      </Tabs>
      <Sheet open={Boolean(selected)} onOpenChange={(o) => {
        if (o) return
        setSelected(null)
        if (orderCode) router.replace('/pharmacy', { scroll: false })
      }}>
        {selected ? (
          <SheetContent title={selected.id} description={dateTime(selected.placedAt)} badge={<span className="flex flex-wrap items-center gap-1"><OrderStatusBadge status={selected.status} />{opsOf(selected) ? <SlaChip order={{ status: selected.status, ops: opsOf(selected)! }} full /> : null}<HandedBackChip at={opsOf(selected)?.handedBackAt ?? null} /></span>} footer={<>
            {canEdit && canCancel(selected) ? <Button variant="destructive-soft" onClick={() => cancel(selected)}><Ban />Cancel</Button> : null}
            {canAssign(selected) ? <Button variant={opsOf(selected)?.handedBackAt ? 'primary' : 'secondary'} onClick={() => void assign(selected)}><Store />{selected.pharmacyId || opsOf(selected)?.handedBackAt ? 'Reassign' : 'Assign to pharmacy'}</Button> : null}
            {LIVE && canEdit && selected.status === 'out_for_delivery' ? <Button variant="secondary" onClick={() => resetCode(selected)}><KeyRound />Reset delivery code</Button> : null}
            {canFleet && canGiveToFleet(selected) ? <Button variant={selected.status === 'out_for_delivery' ? 'secondary' : 'primary'} onClick={() => setFleetFor(selected)}><Bike />{fleetActionLabel(selected)}</Button> : null}
            {LIVE && canReview(selected) ? <Button variant="destructive-soft" onClick={() => reject(selected)}><XCircle />Reject prescription</Button> : null}
            {canReview(selected) ? <Button variant="secondary" onClick={() => verify(selected)}><FileCheck2 />Verify prescription</Button> : null}
            {LIVE && canApprove && selected.status === 'out_for_delivery' ? (isPickup(selected) ? <Button variant="destructive-soft" onClick={() => notCollected(selected)}><TriangleAlert />Not collected</Button> : <Button variant="destructive-soft" onClick={() => recordFailed(selected)}><TriangleAlert />Delivery failed</Button>) : null}
            {LIVE && canApprove && selected.status === 'delivery_failed' ? <Button variant="destructive-soft" onClick={() => returnToStore(selected)}><Warehouse />Return to store</Button> : null}
            {canEdit && next ? <Button onClick={() => advance(selected)}><ChevronRight />Move to {statusLabel(next).toLowerCase()}</Button> : null}
          </>}>
            <KV items={[['Patient', selected.patientName], ['Patient mobile', <PatientMobileReveal key={selected.id} code={selected.id} mobile={selected.patientMobile} />], ['Pharmacy', selected.pharmacyName], ['Deliver to', selected.address], ['Rider', opsOf(selected)?.rider ? <RiderLine key="r" ops={opsOf(selected)!} status={selected.status} /> : (selected.rider ?? 'Not assigned')], ['Prescription', selected.rxRequired ? (selected.rxVerified ? 'Verified' : 'Awaiting verification') : 'Not required'], ['Cancellation', selected.cancelReason ?? '—']]} />
            {selected.status === 'delivery_failed' && opsOf(selected)?.riderKind !== 'fleet' && !(canFleet && canGiveToFleet(selected)) ? (
              <p className="mt-3 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">Usually nothing to do here: {selected.pharmacyId ? 'the pharmacy sends it out again or records the return in its portal when the parcel is back' : 'the order goes out again or is returned to stock by the store'}.{LIVE && canApprove ? ' If the pharmacy can’t (for example, it was deactivated), use Return to store.' : ''}</p>
            ) : null}
            <SelectedDetail order={selected} tick={tick} onPrescriber={LIVE && canApprove && !['cancelled', 'returned'].includes(selected.status) ? () => prescriber(selected) : undefined} />
            <SectionTitle>Bill</SectionTitle>
            <dl className="tnum space-y-1 text-body-sm">
              <div className="flex justify-between"><dt className="text-ink-500">Subtotal</dt><dd>{rupee(selected.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">KDC+ Plus saving</dt><dd>{selected.memberSaving ? `−${rupee(selected.memberSaving)}` : '—'}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Delivery</dt><dd>{selected.delivery ? rupee(selected.delivery) : 'Free'}</dd></div>
              <div className="flex justify-between border-t border-ink-50 pt-1 font-medium text-ink-900"><dt>Total</dt><dd>{rupee(selected.total)}</dd></div>
              {paymentText(selected) ? <div className="flex justify-between"><dt className="text-ink-500">Payment</dt><dd>{paymentText(selected)}</dd></div> : null}
            </dl>
          </SheetContent>
        ) : null}
      </Sheet>
      <AssignDialog
        order={assignFor}
        onClose={() => setAssignFor(null)}
        onDone={(updated) => {
          reload()
          setTick((t) => t + 1)
          setSelected((cur) => (cur && cur.id === updated.id ? updated : cur))
        }}
      />
      <FleetAssignDialog
        order={fleetFor}
        onClose={() => setFleetFor(null)}
        onDone={(updated) => {
          reload()
          setTick((t) => t + 1)
          setSelected((cur) => (cur && cur.id === updated.id ? updated : cur))
        }}
      />
      <OnboardPharmacyDialog
        open={onboarding}
        onClose={() => setOnboarding(false)}
        onCreated={(r) => {
          setOnboarding(false)
          setOnboarded(r)
          reload()
        }}
      />
      {/* The owner's one-time sign-in details; closing them opens the new partner's sheet. */}
      <Dialog open={onboarded !== null} onOpenChange={(o) => { if (!o && onboarded) { setPartner(onboarded.pharmacy); setOnboarded(null) } }}>
        {onboarded ? <CredentialsDialog credentials={onboarded.credentials} onDone={() => { setPartner(onboarded.pharmacy); setOnboarded(null) }} /> : null}
      </Dialog>
      <Sheet open={Boolean(partner)} onOpenChange={(o) => !o && closePartner()}>
        {partner ? <PartnerSheet key={`${partner.id}:${partnerTab ?? ''}`} partner={partner} initialTab={partnerTab} isNew={justAdded} onEdit={() => router.push(editHref(partner.id))} onChanged={reload} /> : null}
      </Sheet>
    </>
  )
}

/** Active / inactive, plus the Wave 3 states that stop assignment: paused, compliance hold. */
function PartnerStatusCell({ p }: { p: PartnerPharmacy }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <PartnerStatusBadge status={p.status} />
      {p.complianceHoldAt || (p.dlValidUntil && p.dlValidUntil < toDateInput(new Date().toISOString())) ? <Chip tone="bad" icon={ShieldAlert} title={p.complianceHoldReason ?? 'Drug licence expired'}>Hold</Chip> : null}
      {p.acceptingOrders === false ? <Chip tone="warn" icon={PauseCircle} title={[p.pauseReason, p.pausedUntil ? `until ${dateTime(p.pausedUntil)}` : null].filter(Boolean).join(' · ') || undefined}>Paused</Chip> : null}
    </span>
  )
}
