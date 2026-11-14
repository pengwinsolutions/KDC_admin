'use client'
import { useState } from 'react'
import { Ban, Building2, CheckCircle2, ChevronRight, Clock4, Eye, FileCheck2, Pencil, Plus, ScrollText, Store, Trash2 } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { KV, PageHeader, PersonCell, SectionTitle, StatRow, StatTile, StatusBadge, statusLabel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, dateTime, rupee } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { LIVE } from '@/lib/api/config'
import { CITIES } from '@/services/reference.service'
import { advanceOrder, cancelOrder, createPharmacy, deletePharmacy, getPharmacyStats, listOrders, listPharmacies, nextOrderStatus, updatePharmacy, verifyPrescription, type PharmacyInput } from '@/services/pharmacy.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import type { Pharmacy, PharmacyOrder } from '@/types'

const orderFilters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: opts(['placed', 'confirmed', 'packed', 'out_for_delivery', 'delivered', 'cancelled', 'returned']) },
  { key: 'rx', label: 'Prescription', options: [{ value: 'pending', label: 'Needs verification' }, { value: 'required', label: 'Rx required' }, { value: 'none', label: 'No Rx needed' }] },
]
const partnerFilters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: opts(['active', 'inactive']) },
  { key: 'city', label: 'Cities', options: plainOpts(CITIES.map((c) => c.city)) },
]
const canCancel = (o: PharmacyOrder) => ['placed', 'confirmed', 'packed'].includes(o.status)

export function PharmacyScreen() {
  const [selected, setSelected] = useState<PharmacyOrder | null>(null)
  const [signal, reload] = useReloader()
  const stats = useResource(getPharmacyStats, String(signal))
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
        fields: [{ name: 'pharmacyCode', label: 'Pharmacy', type: 'select', required: true, full: true, options: (partners?.rows ?? []).map((p) => ({ value: p.id, label: `${p.name}, ${p.city}` })) }],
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
    return fire(() => advanceOrder(o.id), moved, refresh)
  }
  const verify = (o: PharmacyOrder) => fire(() => verifyPrescription(o.id), 'Prescription verified', refresh)
  const cancel = (o: PharmacyOrder) =>
    confirmAction({ title: `Cancel ${o.id}?`, description: `${rupee(o.total)} will be refunded to ${o.patientName}.`, confirmLabel: 'Cancel order', destructive: true, reason: { label: 'Reason', options: plainOpts(['Patient cancelled', 'Medicine out of stock', 'Prescription not valid', 'Delivery not serviceable']) }, onConfirm: async (reason) => { await act(() => cancelOrder(o.id, reason), 'Order cancelled and refunded'); refresh() } })

  const orderColumns: Column<PharmacyOrder>[] = [
    { key: 'id', header: 'Order', sortable: true, cell: (o) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{o.id}</span>, csv: (o) => o.id },
    { key: 'patientName', header: 'Patient', sortable: true, cell: (o) => <PersonCell name={o.patientName} />, csv: (o) => o.patientName },
    { key: 'pharmacyName', header: 'Pharmacy', hideBelow: 'lg', cell: (o) => <span className="line-clamp-1">{o.pharmacyName}</span>, csv: (o) => o.pharmacyName },
    { key: 'itemCount', header: 'Items', sortable: true, align: 'right', hideBelow: 'md', cell: (o) => o.itemCount, csv: (o) => o.itemCount },
    { key: 'total', header: 'Total', sortable: true, align: 'right', cell: (o) => rupee(o.total), csv: (o) => o.total },
    { key: 'placedAt', header: 'Placed', sortable: true, hideBelow: 'md', cell: (o) => <span className="whitespace-nowrap">{dateTime(o.placedAt)}</span>, csv: (o) => dateTime(o.placedAt) },
    { key: 'rx', header: 'Rx', hideBelow: 'xl', cell: (o) => (!o.rxRequired ? <span className="text-ink-300">—</span> : <StatusBadge label={o.rxVerified ? 'Verified' : 'Verify'} tone={o.rxVerified ? 'success' : 'pending'} />), csv: (o) => (o.rxRequired ? (o.rxVerified ? 'Verified' : 'Pending') : 'Not needed') },
    { key: 'status', header: 'Status', sortable: true, cell: (o) => <StatusBadge status={o.status} />, csv: (o) => o.status },
  ]

  const orderActions = (o: PharmacyOrder): RowAction[] => {
    const next = nextOrderStatus(o.status)
    return [
      { label: 'View order', icon: Eye, onSelect: () => setSelected(o) },
      ...(o.rxRequired && !o.rxVerified ? [{ label: 'Verify prescription', icon: FileCheck2, onSelect: () => verify(o) }] : []),
      ...(next ? [{ label: `Move to ${statusLabel(next).toLowerCase()}`, icon: ChevronRight, onSelect: () => advance(o) }] : []),
      ...(canCancel(o) ? [{ label: 'Cancel order', icon: Ban, destructive: true, onSelect: () => cancel(o) }] : []),
    ]
  }

  const partnerForm = (p?: Pharmacy) =>
    openForm<PharmacyInput>({
      title: p ? `Edit ${p.name}` : 'Add pharmacy partner',
      fields: [
        { name: 'name', label: 'Store name', required: true, full: true },
        { name: 'city', label: 'City', type: 'select', required: true, options: plainOpts(CITIES.map((c) => c.city)) },
        { name: 'locality', label: 'Locality', required: true },
        { name: 'licence', label: 'Drug licence no.', required: true, placeholder: 'TS/DL/20B-12345' },
        { name: 'gstin', label: 'GSTIN', required: true, validate: (v) => (/^[0-9A-Z]{15}$/.test(String(v).trim()) ? undefined : 'GSTIN must be 15 characters.') },
        { name: 'phone', label: 'Phone', type: 'tel', required: true },
        { name: 'coverageKm', label: 'Coverage (km)', type: 'number', required: true, min: 1, max: 50 },
        { name: 'commissionPct', label: 'Commission (%)', type: 'number', required: true, min: 0, max: 40 },
        { name: 'status', label: 'Status', type: 'select', required: true, options: opts(['active', 'inactive']) },
      ],
      initial: p ? { ...p } : { commissionPct: 8, coverageKm: 5, status: 'active' },
      submitLabel: p ? 'Save changes' : 'Add partner',
      onSubmit: async (v) => { await act(() => (p ? updatePharmacy(p.id, v) : createPharmacy(v)), p ? 'Partner updated' : 'Partner added'); reload() },
    })

  const partnerColumns: Column<Pharmacy>[] = [
    { key: 'name', header: 'Store', sortable: true, cell: (p) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{p.name}</div><div className="tnum truncate text-caption text-ink-400">{p.licence}</div></div>, csv: (p) => p.name },
    { key: 'city', header: 'City', sortable: true, hideBelow: 'md', cell: (p) => p.city, csv: (p) => p.city },
    { key: 'gstin', header: 'GSTIN', hideBelow: 'xl', cell: (p) => <span className="tnum text-ink-500">{p.gstin}</span>, csv: (p) => p.gstin },
    { key: 'phone', header: 'Phone', hideBelow: 'lg', cell: (p) => <span className="tnum whitespace-nowrap">{p.phone}</span>, csv: (p) => p.phone },
    { key: 'coverageKm', header: 'Coverage', sortable: true, align: 'right', hideBelow: 'lg', cell: (p) => `${p.coverageKm} km`, csv: (p) => p.coverageKm },
    { key: 'commissionPct', header: 'Comm.', sortable: true, align: 'right', cell: (p) => `${p.commissionPct}%`, csv: (p) => p.commissionPct },
    { key: 'rating', header: 'Rating', sortable: true, align: 'right', hideBelow: 'md', cell: (p) => p.rating.toFixed(1), csv: (p) => p.rating },
    { key: 'status', header: 'Status', sortable: true, cell: (p) => <StatusBadge status={p.status} />, csv: (p) => p.status },
  ]

  const partnerActions = (p: Pharmacy): RowAction[] => [
    { label: 'Edit partner', icon: Pencil, onSelect: () => partnerForm(p) },
    { label: p.status === 'active' ? 'Deactivate' : 'Activate', icon: Store, onSelect: () => fire(() => updatePharmacy(p.id, { status: p.status === 'active' ? 'inactive' : 'active' }), 'Partner updated', reload) },
    { label: 'Remove partner', icon: Trash2, destructive: true, onSelect: () => confirmAction({ title: `Remove ${p.name}?`, description: 'The store will no longer receive orders.', confirmLabel: 'Remove', destructive: true, onConfirm: async () => { await act(() => deletePharmacy(p.id), 'Partner removed'); reload() } }) },
  ]

  const s = stats.data
  const next = selected ? nextOrderStatus(selected.status) : null
  return (
    <>
      <PageHeader title="Pharmacy" description="Medicine orders and partner stores." actions={<Button variant="secondary" onClick={() => partnerForm()}><Plus />Add partner</Button>} />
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
      <Tabs defaultValue="orders">
        <TabsList>
          <TabsTrigger value="orders">Orders</TabsTrigger>
          <TabsTrigger value="partners">Partner pharmacies</TabsTrigger>
        </TabsList>
        <TabsContent value="orders">
          <DataTable fetcher={listOrders} columns={orderColumns} rowKey={(o) => o.id} filters={orderFilters} searchPlaceholder="Search order, patient, pharmacy" onRowClick={setSelected} actions={orderActions} reloadSignal={signal} defaultSort={{ key: 'placedAt', dir: 'desc' }} exportName="kdc-pharmacy-orders" emptyTitle="No orders" />
        </TabsContent>
        <TabsContent value="partners">
          <DataTable fetcher={listPharmacies} columns={partnerColumns} rowKey={(p) => p.id} filters={partnerFilters} searchPlaceholder="Search store, city, licence" actions={partnerActions} reloadSignal={signal} defaultSort={{ key: 'name', dir: 'asc' }} exportName="kdc-pharmacy-partners" emptyTitle="No partners yet" />
        </TabsContent>
      </Tabs>
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? (
          <SheetContent title={selected.id} description={dateTime(selected.placedAt)} badge={<StatusBadge status={selected.status} />} footer={<>
            {canCancel(selected) ? <Button variant="destructive-soft" onClick={() => cancel(selected)}><Ban />Cancel</Button> : null}
            {selected.rxRequired && !selected.rxVerified ? <Button variant="secondary" onClick={() => verify(selected)}><FileCheck2 />Verify prescription</Button> : null}
            {next ? <Button onClick={() => advance(selected)}><ChevronRight />Move to {statusLabel(next).toLowerCase()}</Button> : null}
          </>}>
            <KV items={[['Patient', selected.patientName], ['Pharmacy', selected.pharmacyName], ['Deliver to', selected.address], ['Rider', selected.rider ?? 'Not assigned'], ['Prescription', selected.rxRequired ? (selected.rxVerified ? 'Verified' : 'Awaiting verification') : 'Not required'], ['Cancellation', selected.cancelReason ?? '—']]} />
            <SectionTitle>Items</SectionTitle>
            <ul className="divide-y divide-ink-50">
              {selected.lines.map((l) => (
                <li key={l.medicineId} className="tnum flex items-center justify-between gap-3 py-2 text-body-sm">
                  <span className="min-w-0 truncate text-ink-800">{l.name} <span className="text-ink-400">× {l.qty}</span></span>
                  <span>{rupee(l.price * l.qty)}</span>
                </li>
              ))}
            </ul>
            <SectionTitle>Bill</SectionTitle>
            <dl className="tnum space-y-1 text-body-sm">
              <div className="flex justify-between"><dt className="text-ink-500">Subtotal</dt><dd>{rupee(selected.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">KDC+ Plus saving</dt><dd>{selected.memberSaving ? `−${rupee(selected.memberSaving)}` : '—'}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Delivery</dt><dd>{selected.delivery ? rupee(selected.delivery) : 'Free'}</dd></div>
              <div className="flex justify-between border-t border-ink-50 pt-1 font-medium text-ink-900"><dt>Total</dt><dd>{rupee(selected.total)}</dd></div>
            </dl>
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}
