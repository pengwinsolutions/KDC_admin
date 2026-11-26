'use client'
import Link from 'next/link'
import { useCallback } from 'react'
import { ArrowLeft, Pencil, Plus, Power } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatTile, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { count, date } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { createSignatory, getLab, getSignatories, updateLab, updateSignatory, type LabDetail, type Signatory } from '@/services/portal/labs'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import { labForm } from './PartnersScreen'
import { PricesPanel } from './partner-prices'
import { CapacityPanel, ServiceAreasPanel } from './partner-setup'
import { useUrlState } from './shared'

const TABS = ['details', 'prices', 'signatories', 'areas', 'capacity'] as const

/** Labs → Partner labs → one lab (`?tab=` opens a tab). */
export function PartnerScreen({ code }: { code: string }) {
  const url = useUrlState()
  const tab = (TABS as readonly string[]).includes(url.get('tab')) ? url.get('tab') : 'details'
  const fetchLab = useCallback(() => getLab(code), [code])
  const lab = useResource(fetchLab, code)
  const l = lab.data

  if (lab.error) return <Panel><ErrorState message={lab.error} onRetry={lab.reload} /></Panel>
  if (!l) return <div className="space-y-3" aria-busy><Skeleton className="h-8 w-64" /><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>
  const edit = can('labs.edit')

  return (
    <>
      <Link href="/labs/partners" className="mb-2 inline-flex items-center gap-1 text-caption text-ink-500 hover:text-ink-800"><ArrowLeft className="size-3.5" />Partner labs</Link>
      <PageHeader
        title={l.name}
        description={`${l.code} · ${l.locality}, ${l.city} · ${l.nabl.number}`}
        actions={
          <>
            <StatusBadge status={l.status} />
            {edit ? (
              <>
                <Button variant="secondary" onClick={() => (l.status === 'active' ? confirmAction({ title: `Deactivate ${l.name}?`, description: 'No new bookings until it is activated again.', confirmLabel: 'Deactivate', destructive: true, onConfirm: async () => { await act(() => updateLab(l.code, { status: 'inactive' }), 'Lab deactivated'); lab.reload() } }) : fire(() => updateLab(l.code, { status: 'active' }), 'Lab activated', lab.reload))}><Power />{l.status === 'active' ? 'Deactivate' : 'Activate'}</Button>
                <Button onClick={() => labForm(l, () => lab.reload())}><Pencil />Edit details</Button>
              </>
            ) : null}
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile label="Tests priced" value={count(l.counts.testsPriced)} />
        <StatTile label="Active signatories" value={`${l.counts.activeSignatories} / ${l.counts.signatories}`} alert={l.counts.activeSignatories === 0} hint={l.counts.activeSignatories ? undefined : 'Needed to publish reports'} />
        <StatTile label="Service pincodes" value={l.counts.serviceAreas ? count(l.counts.serviceAreas) : 'Whole city'} />
        <StatTile label="Per window" value={count(l.capacity.defaultCapacity)} hint={`${l.capacity.overrides} overrides · cut-off ${l.capacity.cutoffMinutes} min · ${l.capacity.upcomingBlackouts} blackouts ahead`} />
      </div>
      <Tabs value={tab} onValueChange={(v) => url.set({ tab: v === 'details' ? null : v })}>
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="prices">Tests &amp; prices</TabsTrigger>
          <TabsTrigger value="signatories">Signatories</TabsTrigger>
          <TabsTrigger value="areas">Service areas</TabsTrigger>
          <TabsTrigger value="capacity">Capacity</TabsTrigger>
        </TabsList>
        <TabsContent value="details"><Details l={l} /></TabsContent>
        <TabsContent value="prices"><PricesPanel lab={l.code} onChanged={lab.reload} /></TabsContent>
        <TabsContent value="signatories"><Signatories lab={l.code} onChanged={lab.reload} /></TabsContent>
        <TabsContent value="areas"><ServiceAreasPanel lab={l.code} onChanged={lab.reload} /></TabsContent>
        <TabsContent value="capacity"><CapacityPanel lab={l.code} onChanged={lab.reload} /></TabsContent>
      </Tabs>
    </>
  )
}

function Details({ l }: { l: LabDetail }) {
  const v = (x: string | number | null | undefined) => (x === null || x === undefined || x === '' ? '—' : String(x))
  return (
    <Panel>
      <KV
        items={[
          ['Lab name', l.name],
          ['Legal name (invoice seller)', v(l.legalName) === '—' ? `${l.name} (lab name)` : v(l.legalName)],
          ['Address', [l.addressLine, l.locality, l.city, l.pincode].filter(Boolean).join(', ')],
          ['State', v(l.state)],
          ['GSTIN', v(l.gstin)],
          ['Invoice series', `${l.invoicePrefix}/<FY>/00001`],
          ['NABL', `${l.nabl.number}, valid until ${date(l.nabl.expiry)}${l.nablExpiring ? ' (expiring soon)' : ''}`],
          ['Contact person', v(l.contactPerson)],
          ['Phone', v(l.phone)],
          ['Email', v(l.email)],
          ['Commission', l.commissionPct === null ? 'Platform default' : `${l.commissionPct}%`],
          ['Home collection', l.homeCollection ? 'Available' : 'Lab visits only'],
          ['Booking cut-off', `${l.cutoffMinutes} minutes before the window`],
          ['Bookings per window', `${l.defaultSlotCapacity} (shared by home collection and lab visits)`],
          ['Location', l.lat !== null && l.lng !== null ? `${l.lat}, ${l.lng}` : '—'],
          ['Rating', l.rating ? `${Number(l.rating).toFixed(1)} (${l.reviews} reviews)` : 'No reviews yet'],
          ['Added', date(l.createdAt)],
        ]}
      />
    </Panel>
  )
}

function Signatories({ lab, onChanged }: { lab: string; onChanged: () => void }) {
  const fetchRows = useCallback(() => getSignatories(lab), [lab])
  const rows = useResource(fetchRows, lab)
  const edit = can('labs.edit')
  const done = () => {
    rows.reload()
    onChanged()
  }
  const form = (s?: Signatory) =>
    openForm<{ name: string; qualification: string; regNo: string; active: boolean }>({
      title: s ? `Edit ${s.name}` : 'Add signatory',
      description: 'A pathologist who signs this lab’s reports. Their name, qualification and registration are printed on each report.',
      fields: [
        { name: 'name', label: 'Name', required: true, full: true, placeholder: 'Dr. R. Menon' },
        { name: 'qualification', label: 'Qualification', required: true, placeholder: 'MD (Pathology)' },
        { name: 'regNo', label: 'Registration no.', required: true, placeholder: 'TSMC 45678' },
        { name: 'active', label: 'Can sign reports', type: 'switch', full: true },
      ],
      initial: s ? { name: s.name, qualification: s.qualification, regNo: s.regNo, active: s.active } : { active: true },
      submitLabel: s ? 'Save' : 'Add signatory',
      onSubmit: async (v) => {
        await act(() => (s ? updateSignatory(lab, s.id, v) : createSignatory(lab, v)), s ? 'Signatory updated' : 'Signatory added')
        done()
      },
    })
  return (
    <Panel title="Signatories" description="Reports can only be published with one of these, and only active ones." actions={edit ? <Button size="sm" onClick={() => form()}><Plus />Add signatory</Button> : undefined} flush>
      <SimpleTable
        rows={rows.data}
        loading={rows.loading}
        error={rows.error}
        onRetry={rows.reload}
        rowKey={(s) => String(s.id)}
        emptyTitle="No signatories yet"
        emptyBody="Add the lab’s pathologists before publishing reports."
        columns={[
          { key: 'name', header: 'Name', cell: (s) => <span className="font-medium text-ink-800">{s.name}</span> },
          { key: 'q', header: 'Qualification', cell: (s) => s.qualification },
          { key: 'reg', header: 'Registration', cell: (s) => <span className="tnum">{s.regNo}</span> },
          { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.active ? 'active' : 'inactive'} /> },
        ]}
        actions={edit ? (s) => (
          <>
            <Button variant="ghost" size="sm" onClick={() => form(s)}>Edit</Button>
            <Button variant="ghost" size="sm" onClick={() => fire(() => updateSignatory(lab, s.id, { active: !s.active }), s.active ? 'Signatory deactivated' : 'Signatory activated', done)}>{s.active ? 'Deactivate' : 'Activate'}</Button>
          </>
        ) : undefined}
      />
    </Panel>
  )
}
