'use client'
import { LIVE } from '@/lib/api/config'
import { useState } from 'react'
import { BadgeCheck, CalendarCheck2, ChevronRight, Eye, FileCheck2, FlaskConical, Hourglass, Pencil, Plus, Power, Trash2, XCircle } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { KV, PageHeader, PersonCell, StatRow, StatTile, StatusBadge, statusLabel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, date, dateTime, rupee, toDateInput, fromDateTimeInputs } from '@/lib/format'
import { nowIso, DAY } from '@/lib/clock'
import { notExpired } from '@/lib/india'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { CITIES } from '@/services/reference.service'
import { createLab, deleteLab, getLabStats, listBookings, listLabs, setBookingStatus, updateLab, type LabInput } from '@/services/labs.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import type { BookingStatus, Lab, LabBooking } from '@/types'
import { nablNo } from './PartnersScreen'

const labFilters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: opts(['active', 'inactive']) },
  { key: 'city', label: 'Cities', options: plainOpts(CITIES.map((c) => c.city)) },
  { key: 'homeCollection', label: 'Collection', options: [{ value: 'true', label: 'Home collection' }, { value: 'false', label: 'Walk-in only' }] },
]
const bookingFilters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: opts(['scheduled', 'sample_collected', 'processing', 'report_ready', 'cancelled']) },
  { key: 'method', label: 'Methods', options: plainOpts(['Home Collection', 'Walk-in']) },
]
const FLOW: BookingStatus[] = ['scheduled', 'sample_collected', 'processing', 'report_ready']
const nextStep = (s: BookingStatus) => {
  const i = FLOW.indexOf(s)
  const next = i >= 0 && i < FLOW.length - 1 ? FLOW[i + 1] : null
  // Live: "report ready" comes with publishing the report, which the panel can't do yet.
  return LIVE && next === 'report_ready' ? null : next
}
const expiringSoon = (iso: string) => new Date(iso).getTime() - new Date(nowIso()).getTime() < 30 * DAY

export function LabsScreen() {
  const [selected, setSelected] = useState<LabBooking | null>(null)
  const [signal, reload] = useReloader()
  const stats = useResource(getLabStats, String(signal))
  const refresh = () => {
    reload()
    setSelected(null)
  }

  const labForm = (l?: Lab) =>
    openForm<Omit<LabInput, 'nablExpiry'> & { nablExpiryDate: string }>({
      title: l ? `Edit ${l.name}` : 'Add partner lab',
      fields: [
        { name: 'name', label: 'Lab name', required: true, full: true },
        { name: 'city', label: 'City', type: 'select', required: true, options: plainOpts(CITIES.map((c) => c.city)) },
        { name: 'locality', label: 'Locality', required: true },
        { name: 'nabl', label: 'NABL certificate no.', required: true, placeholder: 'NABL MC-1234', validate: (v) => (/^(NABL )?MC-\d{3,5}$/i.test(String(v).trim()) ? undefined : 'Use the certificate number, like MC-1234.') },
        { name: 'nablExpiryDate', label: 'NABL expiry', type: 'date', required: true, validate: notExpired(l?.nablExpiry) },
        { name: 'phone', label: 'Phone', type: 'tel', required: true },
        { name: 'commissionPct', label: 'Commission (%)', type: 'number', required: true, min: 0, max: 40 },
        { name: 'tests', label: 'Tests offered', type: 'number', required: true, min: 0, max: 500 },
        { name: 'status', label: 'Status', type: 'select', required: true, options: opts(['active', 'inactive']) },
        { name: 'homeCollection', label: 'Home collection available', type: 'switch', full: true },
      ],
      initial: l ? { ...l, nablExpiryDate: toDateInput(l.nablExpiry) } : { commissionPct: 15, tests: 40, status: 'active', homeCollection: true },
      submitLabel: l ? 'Save changes' : 'Add lab',
      onSubmit: async ({ nablExpiryDate, ...v }) => {
        const input: LabInput = { ...v, nabl: nablNo(v.nabl), nablExpiry: fromDateTimeInputs(nablExpiryDate, '00:00') }
        await act(() => (l ? updateLab(l.id, input) : createLab(input)), l ? 'Lab updated' : 'Lab added')
        reload()
      },
    })

  const labColumns: Column<Lab>[] = [
    { key: 'name', header: 'Lab', sortable: true, cell: (l) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{l.name}</div><div className="truncate text-caption text-ink-400">{l.locality}, {l.city}</div></div>, csv: (l) => l.name },
    { key: 'nabl', header: 'NABL no.', hideBelow: 'md', cell: (l) => <span className="tnum whitespace-nowrap text-ink-500">{l.nabl}</span>, csv: (l) => l.nabl },
    { key: 'nablExpiry', header: 'NABL expiry', sortable: true, hideBelow: 'lg', cell: (l) => (expiringSoon(l.nablExpiry) ? <StatusBadge label={date(l.nablExpiry)} tone="pending" /> : <span className="whitespace-nowrap">{date(l.nablExpiry)}</span>), csv: (l) => date(l.nablExpiry) },
    { key: 'tests', header: 'Tests', sortable: true, align: 'right', hideBelow: 'md', cell: (l) => l.tests, csv: (l) => l.tests },
    { key: 'rating', header: 'Rating', sortable: true, align: 'right', hideBelow: 'lg', cell: (l) => l.rating.toFixed(1), csv: (l) => l.rating },
    { key: 'homeCollection', header: 'Home', hideBelow: 'xl', cell: (l) => (l.homeCollection ? 'Yes' : 'No'), csv: (l) => (l.homeCollection ? 'Yes' : 'No') },
    { key: 'commissionPct', header: 'Comm.', sortable: true, align: 'right', cell: (l) => `${l.commissionPct}%`, csv: (l) => l.commissionPct },
    { key: 'status', header: 'Status', sortable: true, cell: (l) => <StatusBadge status={l.status} />, csv: (l) => l.status },
  ]

  const labActions = (l: Lab): RowAction[] => [
    { label: 'Edit lab', icon: Pencil, onSelect: () => labForm(l) },
    l.status === 'active'
      ? { label: 'Deactivate', icon: Power, onSelect: () => confirmAction({ title: `Deactivate ${l.name}, ${l.locality}?`, description: 'The lab stops receiving new bookings until activated again.', confirmLabel: 'Deactivate', destructive: true, onConfirm: async () => { await act(() => updateLab(l.id, { status: 'inactive' }), 'Lab deactivated'); reload() } }) }
      : { label: 'Activate', icon: Power, onSelect: () => fire(() => updateLab(l.id, { status: 'active' }), 'Lab updated', reload) },
    { label: 'Remove lab', icon: Trash2, destructive: true, onSelect: () => confirmAction({ title: `Remove ${l.name}, ${l.locality}?`, description: 'The lab will stop receiving bookings.', confirmLabel: 'Remove', destructive: true, onConfirm: async () => { await act(() => deleteLab(l.id), 'Lab removed'); reload() } }) },
  ]

  const advance = (b: LabBooking) => {
    const n = nextStep(b.status)
    if (n) fire(() => setBookingStatus(b.id, n), `Booking moved to ${statusLabel(n).toLowerCase()}`, refresh)
  }
  const cancel = (b: LabBooking) =>
    confirmAction({ title: `Cancel ${b.id}?`, description: `${rupee(b.price)} will be refunded to ${b.patientName}.`, confirmLabel: 'Cancel booking', destructive: true, reason: { label: 'Reason', options: plainOpts(['Patient unavailable', 'Lab slot full', 'Technician unavailable']) }, onConfirm: async (reason) => { await act(() => setBookingStatus(b.id, 'cancelled', reason), 'Booking cancelled and refunded'); refresh() } })

  const bookingColumns: Column<LabBooking>[] = [
    { key: 'id', header: 'Booking', sortable: true, cell: (b) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{b.id}</span>, csv: (b) => b.id },
    { key: 'patientName', header: 'Patient', sortable: true, cell: (b) => <PersonCell name={b.patientName} />, csv: (b) => b.patientName },
    { key: 'testName', header: 'Test', sortable: true, hideBelow: 'md', cell: (b) => <span className="line-clamp-1">{b.testName}</span>, csv: (b) => b.testName },
    { key: 'labName', header: 'Lab', hideBelow: 'xl', cell: (b) => <span className="line-clamp-1">{b.labName}</span>, csv: (b) => b.labName },
    { key: 'method', header: 'Method', hideBelow: 'lg', cell: (b) => b.method, csv: (b) => b.method },
    { key: 'slotAt', header: 'Slot', sortable: true, hideBelow: 'lg', cell: (b) => <span className="whitespace-nowrap">{dateTime(b.slotAt)}</span>, csv: (b) => dateTime(b.slotAt) },
    { key: 'price', header: 'Paid', sortable: true, align: 'right', cell: (b) => rupee(b.price), csv: (b) => b.price },
    { key: 'status', header: 'Status', sortable: true, cell: (b) => <StatusBadge status={b.status} />, csv: (b) => b.status },
  ]

  const bookingActions = (b: LabBooking): RowAction[] => {
    const n = nextStep(b.status)
    return [
      { label: 'View booking', icon: Eye, onSelect: () => setSelected(b) },
      ...(n ? [{ label: `Move to ${statusLabel(n).toLowerCase()}`, icon: ChevronRight, onSelect: () => advance(b) }] : []),
      ...(b.status === 'scheduled' ? [{ label: 'Cancel booking', icon: XCircle, destructive: true, onSelect: () => cancel(b) }] : []),
    ]
  }

  const s = stats.data
  const next = selected ? nextStep(selected.status) : null
  return (
    <>
      <PageHeader title="Labs" description="NABL partner labs and diagnostic bookings." actions={<Button onClick={() => labForm()}><Plus />Add lab</Button>} />
      <StatRow loading={!s}>
        {s ? (
          <>
            <StatTile label="Active partner labs" value={count(s.active)} icon={FlaskConical} />
            <StatTile label="NABL expiring in 30 days" value={count(s.nablExpiring)} icon={BadgeCheck} />
            <StatTile label="Bookings in progress" value={count(s.inProgress)} icon={Hourglass} />
            <StatTile label="Reports ready" value={count(s.reportsReady)} icon={FileCheck2} />
          </>
        ) : null}
      </StatRow>
      <Tabs defaultValue="labs">
        <TabsList>
          <TabsTrigger value="labs">Partner labs</TabsTrigger>
          <TabsTrigger value="bookings">Diagnostic bookings</TabsTrigger>
        </TabsList>
        <TabsContent value="labs">
          <DataTable fetcher={listLabs} columns={labColumns} rowKey={(l) => l.id} filters={labFilters} searchPlaceholder="Search lab, city, NABL number" actions={labActions} reloadSignal={signal} defaultSort={{ key: 'name', dir: 'asc' }} exportName="kdc-labs" emptyTitle="No partner labs" />
        </TabsContent>
        <TabsContent value="bookings">
          <DataTable fetcher={listBookings} columns={bookingColumns} rowKey={(b) => b.id} filters={bookingFilters} searchPlaceholder="Search booking, patient, test" onRowClick={setSelected} actions={bookingActions} reloadSignal={signal} defaultSort={{ key: 'slotAt', dir: 'desc' }} exportName="kdc-lab-bookings" emptyTitle="No bookings" />
        </TabsContent>
      </Tabs>
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? (
          <SheetContent title={selected.id} description={selected.testName} badge={<StatusBadge status={selected.status} />} footer={<>
            {selected.status === 'scheduled' ? <Button variant="destructive-soft" onClick={() => cancel(selected)}><XCircle />Cancel booking</Button> : null}
            {next ? <Button onClick={() => advance(selected)}><CalendarCheck2 />Move to {statusLabel(next).toLowerCase()}</Button> : null}
          </>}>
            <KV items={[['Patient', selected.patientName], ['Test', selected.testName], ['Lab', selected.labName], ['Method', selected.method], ['Slot', dateTime(selected.slotAt)], ['Technician', selected.technician ?? 'Not needed'], ['Patient paid', rupee(selected.price)], ['KDC+ Plus saving', selected.memberSaving ? rupee(selected.memberSaving) : 'None'], ['Cancellation', selected.cancelReason ?? '—']]} />
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}
