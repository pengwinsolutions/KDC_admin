'use client'
import { useCallback, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { Boxes, ExternalLink, MapPin, Maximize2, Pencil, ShieldCheck, Store, UsersRound, type LucideIcon } from 'lucide-react'
import { DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { SheetContent } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'
import { createPharmacyLogin, invitePharmacyStaff, listPartnerInventory, listPartnerMovements, listPharmacyStaff, resendPharmacyInvite, resetPharmacyLogin, revokePharmacyInvite, setPharmacyStaffAccess, setPharmacyStaffBlocked, signOutPharmacyStaff, updatePharmacyStaffProfile, type PartnerPharmacy } from '@/services/pharmacy.service'
import { getCompliance, getStoreProfile } from '@/services/pharmacy-partner.service'
import { can, managesPharmacies } from '@/store/session.store'
import type { ListParams, Pharmacy } from '@/types'
import { NeedsServer, inventoryColumns, inventoryFilters, movementColumns, movementFilters } from '../inventory/shared'
import { FinanceProfileTab } from '../pharmacy-finance/FinanceProfileTab'
import { StaffManager, type StaffActions } from './StaffManager'
import { ComplianceTab } from './partner/ComplianceTab'
import { ActivityTab, AvailabilityTab, RegistersTab } from './partner/RecordTabs'
import { SettingsTab, mapsUrl } from './partner/SettingsTab'
import { StoreStatusPill } from './partner/shared'
import { OnboardingReview, PartnerStatusBadge, isOnboardingStatus } from './partner/OnboardingReview'

export const partnerHref = (code: string) => `/pharmacy/partners/${encodeURIComponent(code)}`

export type PartnerTab = 'details' | 'settings' | 'compliance' | 'availability' | 'inventory' | 'movements' | 'registers' | 'finance' | 'activity'
export const PARTNER_TABS: PartnerTab[] = ['details', 'settings', 'compliance', 'availability', 'inventory', 'movements', 'registers', 'finance', 'activity']
const TAB_LABEL: Record<PartnerTab, string> = { details: 'Details', settings: 'Settings', compliance: 'Documents', availability: 'Availability', inventory: 'Inventory', movements: 'Movements', registers: 'Registers', finance: 'Finance', activity: 'Activity' }

/** The store status pill (Open now / Closed / Paused / On compliance hold), live only. */
export function PartnerStatus({ partner, tick = 0 }: { partner: Pharmacy; tick?: number }) {
  const fetcher = useCallback(() => getStoreProfile(partner.id), [partner.id])
  const res = useResource(fetcher, `${partner.id}:${partner.status}:${tick}`, { keepOnError: true })
  // Onboarding / in review: not trading yet, so no Open / Closed pill.
  if (!LIVE || !res.data || isOnboardingStatus(partner.status)) return <PartnerStatusBadge status={partner.status} />
  return <span className="flex flex-wrap items-center gap-1.5"><PartnerStatusBadge status={partner.status} /><StoreStatusPill status={res.data.storeStatus} active={partner.status === 'active'} /></span>
}

/**
 * A partner pharmacy's details and staff, its Wave 3 store settings and compliance, and
 * (read-only) its availability, stock, ledger, H1/X registers and activity log. Shared by the
 * partner sheet and the full page (`/pharmacy/partners/:code`).
 */
export function PartnerTabs({ partner: initial, tab, onTab, onPartnerChange, onStatusChange, initialTab = 'details', isNew }: { partner: PartnerPharmacy; tab?: PartnerTab; onTab?: (t: PartnerTab) => void; onPartnerChange?: (p: PartnerPharmacy) => void; onStatusChange?: () => void; initialTab?: PartnerTab; isNew?: boolean }) {
  const [partner, setPartner] = useState<PartnerPharmacy>(initial)
  const [own, setOwn] = useState<PartnerTab>(initialTab)
  const current = tab ?? own
  const setTab = (t: string) => (onTab ? onTab(t as PartnerTab) : setOwn(t as PartnerTab))
  const changed = (p: PartnerPharmacy) => {
    setPartner(p)
    onPartnerChange?.(p)
  }
  const [tick, setTick] = useState(0)
  const fetchCompliance = useCallback(() => (LIVE ? getCompliance(partner.id) : Promise.resolve(null)), [partner.id])
  const compliance = useResource(fetchCompliance, `${partner.id}:${tick}`, { keepOnError: true })
  const fetchProfile = useCallback(() => (LIVE ? getStoreProfile(partner.id) : Promise.resolve(null)), [partner.id])
  const profile = useResource(fetchProfile, `${partner.id}:${tick}`, { keepOnError: true })
  const toReview = (compliance.data?.pendingReview ?? 0) + (profile.data?.pendingChanges.length ?? 0)
  const alert = Boolean(compliance.data?.complianceHold)
  const p = partner
  return (
    <>
    <OnboardingReview
      partner={p}
      compliance={compliance.data ?? null}
      onChanged={(x) => { changed(x); setTick((n) => n + 1); onStatusChange?.() }}
      onOpenDocuments={() => setTab('compliance')}
      onDocumentsChanged={() => { setTick((n) => n + 1); onStatusChange?.() }}
    />
    <Tabs value={current} onValueChange={setTab}>
      <TabsList>
        {PARTNER_TABS.map((t) => (
          <TabsTrigger key={t} value={t}>
            {TAB_LABEL[t]}
            {t === 'compliance' && (toReview || alert) ? <span className={`tnum ml-1.5 inline-grid h-4.5 min-w-4.5 place-items-center rounded-full px-1 text-[10px] leading-none font-bold text-white ${alert ? 'bg-critical-600' : 'bg-brand-600'}`} aria-label={alert ? 'On compliance hold' : `${toReview} to review`}>{alert ? '!' : toReview}</span> : null}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="details">
        <DetailsTab partner={p} />
      </TabsContent>
      <TabsContent value="settings">{LIVE ? <SettingsTab partner={p} onPartnerChange={(x) => { changed(x); setTick((n) => n + 1) }} onChanged={() => { setTick((n) => n + 1); onStatusChange?.() }} /> : <NeedsServer what="Store settings" />}</TabsContent>
      <TabsContent value="compliance">{LIVE ? <ComplianceTab code={p.id} isNew={isNew} onChanged={() => { setTick((n) => n + 1); onStatusChange?.() }} /> : <NeedsServer what="Compliance" />}</TabsContent>
      <TabsContent value="availability">{LIVE ? <AvailabilityTab code={p.id} /> : <NeedsServer what="Availability" />}</TabsContent>
      <TabsContent value="inventory">
        <PartnerInventory partner={p} />
      </TabsContent>
      <TabsContent value="movements">
        <PartnerMovements partner={p} />
      </TabsContent>
      <TabsContent value="registers">{LIVE ? <RegistersTab code={p.id} /> : <NeedsServer what="Registers" />}</TabsContent>
      <TabsContent value="finance">{LIVE ? <FinanceProfileTab code={p.id} name={p.name} commissionPct={p.commissionPct} /> : <NeedsServer what="Settlements" />}</TabsContent>
      <TabsContent value="activity">{LIVE ? <ActivityTab code={p.id} /> : <NeedsServer what="The activity log" />}</TabsContent>
    </Tabs>
    </>
  )
}

function DetailsTab({ partner: p }: { partner: PartnerPharmacy }) {
  const fetchStaff = useCallback(() => listPharmacyStaff(p.id), [p.id])
  const staff = useResource(fetchStaff, p.id)
  // As the server: approvers and operations manage portal logins; a Pharmacy Employee only sees them.
  const canManage = managesPharmacies()
  const hasOwner = Boolean(staff.data?.some((s) => s.role === 'owner' && s.status !== 'blocked'))
  const staffActions: StaffActions = {
    invite: (input) => invitePharmacyStaff(p.id, input),
    resend: (id, share) => resendPharmacyInvite(p.id, id, share),
    revoke: (id) => revokePharmacyInvite(p.id, id),
    setBlocked: (id, blocked, reason) => setPharmacyStaffBlocked(p.id, id, blocked, reason),
    signOut: (id) => signOutPharmacyStaff(p.id, id),
    setAccess: (id, input) => setPharmacyStaffAccess(p.id, id, input),
    updateProfile: (id, profile) => updatePharmacyStaffProfile(p.id, id, profile),
    createLogin: (input) => createPharmacyLogin(p.id, input),
    resetPassword: (id) => resetPharmacyLogin(p.id, id),
  }
  return (
    <>
      <div className="@container">
        <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2">
          <InfoCard Icon={ShieldCheck} title="Business & licensing" rows={[
            ['Legal name', p.legalName || null],
            ['Drug licence', p.licence || null],
            ['Licence valid until', p.dlValidUntil ? date(p.dlValidUntil) : null],
            ['GSTIN', p.gstin || null],
            ['Pharmacist', [p.pharmacistName, p.pharmacistRegNo ? `Reg. ${p.pharmacistRegNo}` : null].filter(Boolean).join(' · ') || null],
            ['Rx verification', p.requirePharmacistReg ? 'Registered pharmacist required' : 'Anyone with the permission'],
          ]} />
          <InfoCard Icon={MapPin} title="Contact & location" rows={[
            ['Phone', p.phone ? `+91 ${p.phone}` : null],
            ['Email', p.email || null],
            ['Address', [p.addressLine, p.locality, p.city, p.pincode].filter(Boolean).join(', ') || null],
            ['State', p.state || null],
            ['Map position', p.lat !== null && p.lat !== undefined && p.lng !== null && p.lng !== undefined ? <a key="m" href={mapsUrl(p.lat, p.lng)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">{p.lat.toFixed(5)}, {p.lng.toFixed(5)}<ExternalLink className="size-3" aria-hidden /></a> : null],
          ]} />
          <InfoCard Icon={Store} title="Commercial" rows={[
            ['Partner ID', p.id],
            ['Delivery radius', p.coverageKm ? `${p.coverageKm} km` : null],
            ['Commission', p.commissionDefault ? 'Platform default' : `${p.commissionPct}%`],
            ['Invoice prefix', p.invoicePrefix || null],
          ]} />
          <InfoCard Icon={Boxes} title="Stock rules" rows={[
            ['Near expiry', `${p.nearExpiryDays ?? 90} days`],
            ['Min. shelf life', `${p.minShelfLifeDays ?? 30} days`],
            ['Reorder at', `${p.defaultReorderLevel ?? 10} units`],
          ]} />
        </div>
      </div>
      <div className="mt-6 overflow-hidden rounded-card ring-1 ring-ink-100">
        <div className="flex items-start gap-3 border-b border-ink-100 bg-ink-50/60 px-4 py-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-tile bg-white text-brand-600 ring-1 ring-ink-100"><UsersRound className="size-4" aria-hidden /></span>
          <div className="min-w-0">
            <h3 className="text-body-sm font-semibold text-ink-900">Partner portal accounts</h3>
            <p className="text-caption text-ink-500">
              People who sign in to this store’s KDC+ Partner portal. Each invitation is a single-use link that expires after 72 hours.
              {canManage && staff.data && !hasOwner ? <span className="font-medium text-caution-700"> No owner yet: invite the owner first.</span> : null}
            </p>
          </div>
        </div>
        <div className="pt-3 [&>div:first-child]:px-4">
          <StaffManager pharmacyName={p.name} rows={staff.data} loading={staff.loading} error={staff.error} reload={staff.reload} actions={staffActions} withRole manageable={() => true} canManage={canManage} inviteLabel={hasOwner ? 'Invite' : 'Invite owner'} />
        </div>
      </div>
    </>
  )
}

/** A titled group of label / value rows; empty values read "Not entered". */
function InfoCard({ Icon, title, rows }: { Icon: LucideIcon; title: string; rows: [string, ReactNode][] }) {
  return (
    <section className="overflow-hidden rounded-card bg-white ring-1 ring-ink-100">
      <h3 className="flex items-center gap-2 border-b border-ink-100 bg-ink-50/60 px-4 py-2.5 text-body-sm font-semibold text-ink-900">
        <Icon className="size-4 text-brand-600" aria-hidden />
        {title}
      </h3>
      <dl className="divide-y divide-ink-50">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)] gap-3 px-4 py-2.5">
            <dt className="text-caption text-ink-500">{k}</dt>
            <dd className={cn('tnum min-w-0 break-words text-body-sm', v === null || v === '' ? 'italic text-ink-300' : 'font-medium text-ink-900')}>{v === null || v === '' ? 'Not entered' : v}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function PartnerInventory({ partner: p }: { partner: Pharmacy }) {
  const fetchInventory = useCallback((q: ListParams) => listPartnerInventory(p.id, q), [p.id])
  if (!LIVE) return <NeedsServer what="Inventory" />
  return (
    <div className="-mx-5">
      <DataTable fetcher={fetchInventory} columns={inventoryColumns(undefined, true)} rowKey={(r) => r.medicineCode} filters={inventoryFilters} searchPlaceholder="Search medicine" exportName={`kdc-${p.id}-inventory`} emptyTitle="No stock yet" emptyBody="Stock appears once the pharmacy receives it in its portal." pageSize={10} />
    </div>
  )
}

function PartnerMovements({ partner: p }: { partner: Pharmacy }) {
  const fetchMovements = useCallback((q: ListParams) => listPartnerMovements(p.id, q), [p.id])
  if (!LIVE) return <NeedsServer what="The stock ledger" />
  return (
    <div className="-mx-5">
      <DataTable fetcher={fetchMovements} columns={movementColumns} rowKey={(m) => m.id} filters={movementFilters} searchPlaceholder="Search medicine, batch, reference" exportName={`kdc-${p.id}-movements`} emptyTitle="No stock movements" pageSize={10} />
    </div>
  )
}

/** A partner pharmacy in a side sheet (from the partner list); "Full page" opens the same tabs wider. */
export function PartnerSheet({ partner, onEdit, onChanged, initialTab, isNew }: { partner: PartnerPharmacy; onEdit: () => void; onChanged?: () => void; initialTab?: PartnerTab; isNew?: boolean }) {
  const [tick, setTick] = useState(0)
  // The latest copy after an action in the tabs (approval changes the status in the header).
  const [p, setP] = useState<PartnerPharmacy>(partner)
  return (
    <SheetContent
      title={p.name}
      description={[p.locality, p.city].filter(Boolean).join(', ') || (isOnboardingStatus(p.status) ? 'Details to come from the pharmacy' : p.id)}
      badge={<PartnerStatus partner={p} tick={tick} />}
      className="sm:max-w-[820px]"
      footer={
        <>
          <Button variant="ghost" asChild><Link href={partnerHref(p.id)}><Maximize2 />Full page</Link></Button>
          {can('pharmacy.edit') ? <Button variant="secondary" onClick={onEdit}><Pencil />Edit partner</Button> : null}
        </>
      }
    >
      <PartnerTabs partner={partner} initialTab={initialTab} isNew={isNew} onPartnerChange={(x) => { setP(x); setTick((n) => n + 1); onChanged?.() }} onStatusChange={() => setTick((n) => n + 1)} />
    </SheetContent>
  )
}
