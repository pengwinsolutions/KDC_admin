'use client'
import { PackageX, Pencil, Plus, Power, Trash2 } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useReloader } from '@/hooks/useReloader'
import { count, rupee } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { MEDICINE_CATEGORIES } from '@/services/reference.service'
import { createMedicine, deleteMedicine, listMedicines, setStockBulk, updateMedicine, type MedicineInput } from '@/services/medicines.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import type { Medicine } from '@/types'

/** Built on render: specialties and categories come from the server in live mode. */
const filters = (): FilterDef[] => [
  { key: 'category', label: 'Categories', options: plainOpts(MEDICINE_CATEGORIES) },
  { key: 'rx', label: 'Rx type', options: [{ value: 'rx', label: 'Prescription' }, { value: 'otc', label: 'OTC' }] },
  { key: 'stock', label: 'Stock', options: [{ value: 'ok', label: 'In stock' }, { value: 'low', label: 'Low stock' }, { value: 'out', label: 'Out of stock' }] },
  { key: 'status', label: 'Statuses', options: opts(['active', 'discontinued']) },
]

function stockBadge(m: Medicine) {
  if (m.stock === 0) return <StatusBadge label="Out of stock" tone="danger" />
  if (m.stock < 30) return <StatusBadge label={`Low · ${m.stock}`} tone="pending" />
  return <StatusBadge label={`In stock · ${count(m.stock)}`} tone="success" />
}

const columns: Column<Medicine>[] = [
  { key: 'name', header: 'Medicine', sortable: true, cell: (m) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{m.name}</div><div className="truncate text-caption text-ink-400">{m.generic}</div></div>, csv: (m) => m.name },
  { key: 'brand', header: 'Brand', sortable: true, hideBelow: 'lg', cell: (m) => m.brand, csv: (m) => m.brand },
  { key: 'category', header: 'Category', sortable: true, hideBelow: 'md', cell: (m) => m.category, csv: (m) => m.category },
  { key: 'pack', header: 'Pack', hideBelow: 'xl', cell: (m) => m.pack, csv: (m) => m.pack },
  { key: 'rx', header: 'Type', hideBelow: 'lg', cell: (m) => (m.rx ? 'Rx' : 'OTC'), csv: (m) => (m.rx ? 'Rx' : 'OTC') },
  { key: 'mrp', header: 'MRP', sortable: true, align: 'right', hideBelow: 'md', cell: (m) => rupee(m.mrp), csv: (m) => m.mrp },
  { key: 'price', header: 'Price', sortable: true, align: 'right', cell: (m) => rupee(m.price), csv: (m) => m.price },
  { key: 'stock', header: 'Stock', sortable: true, cell: stockBadge, csv: (m) => m.stock },
  { key: 'status', header: 'Status', sortable: true, hideBelow: 'md', cell: (m) => <StatusBadge status={m.status} />, csv: (m) => m.status },
]

export function MedicinesScreen() {
  const [signal, reload] = useReloader()

  const form = (m?: Medicine) =>
    openForm<MedicineInput>({
      title: m ? `Edit ${m.name}` : 'Add medicine',
      fields: [
        { name: 'name', label: 'Name', required: true, full: true },
        { name: 'generic', label: 'Generic / composition', required: true, full: true },
        { name: 'brand', label: 'Brand', required: true },
        { name: 'category', label: 'Category', type: 'select', required: true, options: plainOpts(MEDICINE_CATEGORIES) },
        { name: 'pack', label: 'Pack size', required: true, placeholder: 'Strip of 15 tablets' },
        { name: 'stock', label: 'Stock', type: 'number', required: true, min: 0, max: 100000 },
        { name: 'mrp', label: 'MRP (₹)', type: 'number', required: true, min: 1 },
        { name: 'price', label: 'Selling price (₹)', type: 'number', required: true, min: 1, validate: (v, all) => (Number(v) > Number(all.mrp) ? 'Selling price cannot exceed MRP.' : undefined) },
        { name: 'status', label: 'Status', type: 'select', required: true, options: opts(['active', 'discontinued']) },
        { name: 'rx', label: 'Prescription required', type: 'switch' },
      ],
      initial: m ? { ...m } : { status: 'active', stock: 100, rx: false },
      submitLabel: m ? 'Save changes' : 'Add medicine',
      onSubmit: async (v) => { await act(() => (m ? updateMedicine(m.id, v) : createMedicine(v)), m ? 'Medicine updated' : 'Medicine added'); reload() },
    })

  const remove = (m: Medicine) =>
    confirmAction({ title: `Delete ${m.name}?`, description: 'It will be removed from the catalogue.', confirmLabel: 'Delete', destructive: true, onConfirm: async () => { await act(() => deleteMedicine(m.id), 'Medicine deleted'); reload() } })

  const actions = (m: Medicine): RowAction[] => [
    { label: 'Edit', icon: Pencil, onSelect: () => form(m) },
    { label: m.stock === 0 ? 'Restock to 100' : 'Mark out of stock', icon: PackageX, onSelect: () => fire(() => updateMedicine(m.id, { stock: m.stock === 0 ? 100 : 0 }), m.stock === 0 ? 'Restocked' : 'Marked out of stock', reload) },
    { label: m.status === 'active' ? 'Discontinue' : 'Reactivate', icon: Power, onSelect: () => fire(() => updateMedicine(m.id, { status: m.status === 'active' ? 'discontinued' : 'active' }), 'Medicine updated', reload) },
    { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => remove(m) },
  ]

  return (
    <>
      <PageHeader title="Medicines" description="The KDC+ pharmacy catalogue." actions={<Button onClick={() => form()}><Plus />Add medicine</Button>} />
      <DataTable
        fetcher={listMedicines}
        columns={columns}
        rowKey={(m) => m.id}
        filters={filters()}
        searchPlaceholder="Search name, generic, brand"
        actions={actions}
        reloadSignal={signal}
        defaultSort={{ key: 'name', dir: 'asc' }}
        exportName="kdc-medicines"
        emptyTitle="No medicines"
        bulkActions={(rows, clear) => (
          <>
            <Button size="sm" variant="secondary" onClick={() => fire(() => setStockBulk(rows.map((r) => r.id), 0), `${rows.length} marked out of stock`, () => { clear(); reload() })}>Mark out of stock</Button>
            <Button size="sm" variant="secondary" onClick={() => fire(() => setStockBulk(rows.map((r) => r.id), 100), `${rows.length} restocked to 100`, () => { clear(); reload() })}>Restock to 100</Button>
          </>
        )}
      />
    </>
  )
}
