'use client'
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { Maximize2, Pencil } from 'lucide-react'
import { DataTable } from '@/components/data/data-table'
import { KV, SectionTitle, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { SheetContent } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { date } from '@/lib/format'
import { createPharmacyLogin, invitePharmacyStaff, listPartnerInventory, listPartnerMovements, listPharmacyStaff, resendPharmacyInvite, resetPharmacyLogin, revokePharmacyInvite, setPharmacyStaffAccess, setPharmacyStaffBlocked, signOutPharmacyStaff, updatePharmacyStaffProfile, type PartnerPharmacy } from '@/services/pharmacy.service'
import { getCompliance, getStoreProfile } from '@/services/pharmacy-partner.service'
import { can } from '@/store/session.store'
import type { ListParams, Pharmacy } from '@/types'
import { NeedsServer, inventoryColumns, inventoryFilters, movementColumns, movementFilters } from '../inventory/shared'
import { FinanceProfileTab } from '../pharmacy-finance/FinanceProfileTab'
import { StaffManager, type StaffActions } from './StaffManager'
import { ComplianceTab } from './partner/ComplianceTab'
import { ActivityTab, AvailabilityTab, RegistersTab } from './partner/RecordTabs'
import { SettingsTab, mapsUrl } from './partner/SettingsTab'
import { StoreStatusPill } from './partner/shared'

export const partnerHref = (code: string) => `/pharmacy/partners/${encodeURIComponent(code)}`

export type PartnerTab = 'details' | 'settings' | 'compliance' | 'availability' | 'inventory' | 'movements' | 'registers' | 'finance' | 'activity'
export const PARTNER_TABS: PartnerTab[] = ['details', 'settings', 'compliance', 'availability', 'inventory', 'movements', 'registers', 'finance', 'activity']
const TAB_LABEL: Record<PartnerTab, string> = { details: 'Details', settings: 'Settings', compliance: 'Documents', availability: 'Availability', inventory: 'Inventory', movements: 'Movements', registers: 'Registers', finance: 'Finance', activity: 'Activity' }

/** The store status pill (Open now / Closed / Paused / On compliance hold), live only. */
export function PartnerStatus({ partner, tick = 0 }: { partner: Pharmacy; tick?: number }) {
  const fetcher = useCallback(() => getStoreProfile(partner.id), [partner.id])
  const res = useResource(fetcher, `${partner.id}:${partner.status}:${tick}`, { keepOnError: true })
  if (!LIVE || !res.data) return <StatusBadge status={partner.status} />
  return <span className="flex flex-wrap items-center gap-1.5"><StatusBadge status={partner.status} /><StoreStatusPill status={res.data.storeStatus} active={partner.status === 'active'} /></span>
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
  )
}

function DetailsTab({ partner: p }: { partner: PartnerPharmacy }) {
  const fetchStaff = useCallback(() => listPharmacyStaff(p.id), [p.id])
  const staff = useResource(fetchStaff, p.id)
  const canManage = can('pharmacy.edit')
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
      <KV
        items={[
          ['Partner ID', p.id],
          ['Legal name', p.legalName || '—'],
          ['Address', [p.addressLine, p.locality, p.city, p.pincode].filter(Boolean).join(', ') || '—'],
          ['State', p.state || '—'],
          ['Drug licence', `${p.licence}${p.dlValidUntil ? ` · valid until ${date(p.dlValidUntil)}` : ''}`],
          ['GSTIN', p.gstin],
          ['Pharmacist', [p.pharmacistName, p.pharmacistRegNo ? `Reg. ${p.pharmacistRegNo}` : null].filter(Boolean).join(' · ') || '—'],
          ['Rx verification', p.requirePharmacistReg ? 'Registered pharmacist required' : 'Anyone with the permission'],
          ['Phone', p.phone],
          ['Email', p.email || '—'],
          ['Map position', p.lat !== null && p.lat !== undefined && p.lng !== null && p.lng !== undefined ? <a key="m" href={mapsUrl(p.lat, p.lng)} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</a> : '—'],
          ['Coverage', `${p.coverageKm} km`],
          ['Commission', p.commissionDefault ? 'Platform default' : `${p.commissionPct}%`],
          ['Invoice prefix', p.invoicePrefix || '—'],
          ['Stock rules', `Near expiry ${p.nearExpiryDays ?? 90} d · min. shelf life ${p.minShelfLifeDays ?? 30} d · reorder at ${p.defaultReorderLevel ?? 10}`],
        ]}
      />
      <SectionTitle className="mt-6 mb-1">Partner portal accounts</SectionTitle>
      <p className="mb-2 text-caption text-ink-400">
        People who sign in to this store’s KDC+ Partner portal. Each invitation is a single-use link that expires after 72 hours.
        {canManage && staff.data && !hasOwner ? <span className="font-medium text-caution-700"> No owner yet: invite the owner first.</span> : null}
      </p>
      <div className="-mx-5 [&>div:first-child]:px-5">
        <StaffManager pharmacyName={p.name} rows={staff.data} loading={staff.loading} error={staff.error} reload={staff.reload} actions={staffActions} withRole manageable={() => true} canManage={canManage} inviteLabel={hasOwner ? 'Invite' : 'Invite owner'} />
      </div>
    </>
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
  const p = partner
  return (
    <SheetContent
      title={p.name}
      description={`${p.locality}, ${p.city}`}
      badge={<PartnerStatus partner={p} tick={tick} />}
      className="sm:max-w-[820px]"
      footer={
        <>
          <Button variant="ghost" asChild><Link href={partnerHref(p.id)}><Maximize2 />Full page</Link></Button>
          {can('pharmacy.edit') ? <Button variant="secondary" onClick={onEdit}><Pencil />Edit partner</Button> : null}
        </>
      }
    >
      <PartnerTabs partner={p} initialTab={initialTab} isNew={isNew} onPartnerChange={() => { setTick((n) => n + 1); onChanged?.() }} onStatusChange={() => setTick((n) => n + 1)} />
    </SheetContent>
  )
}
