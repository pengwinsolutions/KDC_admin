'use client'
import { Pencil, Plus, Power, Trash2 } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useReloader } from '@/hooks/useReloader'
import { rupee } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { TEST_CATEGORIES } from '@/services/reference.service'
import { LIVE } from '@/lib/api/config'
import { createLabTest, deleteLabTest, listLabTests, updateLabTest, type LabTestInput } from '@/services/labs.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import type { LabTest } from '@/types'

/** Built on render: specialties and categories come from the server in live mode. */
const filters = (): FilterDef[] => [
  { key: 'category', label: 'Categories', options: plainOpts(TEST_CATEGORIES) },
  { key: 'homeCollection', label: 'Collection', options: [{ value: 'true', label: 'Home collection' }, { value: 'false', label: 'Walk-in only' }] },
  { key: 'status', label: 'Statuses', options: opts(['active', 'inactive']) },
]

const columns: Column<LabTest>[] = [
  { key: 'name', header: 'Test', sortable: true, cell: (t) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{t.name}</div><div className="tnum truncate text-caption text-ink-400">{t.id}</div></div>, csv: (t) => t.name },
  { key: 'category', header: 'Category', sortable: true, hideBelow: 'md', cell: (t) => t.category, csv: (t) => t.category },
  { key: 'parameters', header: 'Params', sortable: true, align: 'right', hideBelow: 'lg', cell: (t) => t.parameters, csv: (t) => t.parameters },
  { key: 'fasting', header: 'Fasting', hideBelow: 'xl', cell: (t) => t.fasting, csv: (t) => t.fasting },
  { key: 'reportIn', header: 'Report in', hideBelow: 'lg', cell: (t) => t.reportIn, csv: (t) => t.reportIn },
  { key: 'mrp', header: 'MRP', sortable: true, align: 'right', hideBelow: 'md', cell: (t) => rupee(t.mrp), csv: (t) => t.mrp },
  { key: 'price', header: 'Price', sortable: true, align: 'right', cell: (t) => rupee(t.price), csv: (t) => t.price },
  { key: 'status', header: 'Status', sortable: true, cell: (t) => <StatusBadge status={t.status} />, csv: (t) => t.status },
]

export function LabTestsScreen() {
  const [signal, reload] = useReloader()

  const form = (t?: LabTest) =>
    openForm<LabTestInput>({
      title: t ? `Edit ${t.short}` : 'Add lab test',
      fields: [
        { name: 'name', label: 'Test name', required: true, full: true },
        { name: 'short', label: 'Short name', required: true },
        { name: 'category', label: 'Category', type: 'select', required: true, options: plainOpts(TEST_CATEGORIES) },
        { name: 'parameters', label: 'Parameters', type: 'number', required: true, min: 1, max: 200 },
        { name: 'fasting', label: 'Fasting', required: true, placeholder: 'Not required' },
        { name: 'reportIn', label: 'Report in', required: true, placeholder: '12 hours' },
        { name: 'mrp', label: 'MRP (₹)', type: 'number', required: true, min: 1 },
        { name: 'price', label: 'Price (₹)', type: 'number', required: true, min: 1, validate: (v, all) => (Number(v) > Number(all.mrp) ? 'Price cannot exceed MRP.' : undefined) },
        { name: 'status', label: 'Status', type: 'select', required: true, options: opts(['active', 'inactive']) },
        { name: 'homeCollection', label: 'Home collection', type: 'switch' },
        ...(LIVE && !t ? [{ name: 'sampleTypes' as const, label: 'Sample tubes', required: true, full: true, placeholder: 'EDTA, SST', hint: 'What the field agent collects: EDTA, SST, FLU, CIT or URN, separated by commas.' }] : []),
        { name: 'description', label: 'Description', type: 'textarea', required: true, full: true },
      ],
      initial: t ? { ...t } : { status: 'active', homeCollection: true },
      submitLabel: t ? 'Save changes' : 'Add test',
      onSubmit: async (v) => { await act(() => (t ? updateLabTest(t.id, v) : createLabTest(v)), t ? 'Test updated' : 'Test added'); reload() },
    })

  const actions = (t: LabTest): RowAction[] => [
    { label: 'Edit', icon: Pencil, onSelect: () => form(t) },
    { label: t.status === 'active' ? 'Deactivate' : 'Activate', icon: Power, onSelect: () => fire(() => updateLabTest(t.id, { status: t.status === 'active' ? 'inactive' : 'active' }), 'Test updated', reload) },
    ...(LIVE ? [] : [{ label: 'Delete', icon: Trash2, destructive: true, onSelect: () => confirmAction({ title: `Delete ${t.short}?`, confirmLabel: 'Delete', destructive: true, onConfirm: async () => { await act(() => deleteLabTest(t.id), 'Test deleted'); reload() } }) }]),
  ]

  return (
    <>
      <PageHeader title="Lab tests" description="The diagnostics catalogue shown in the patient app." actions={<Button onClick={() => form()}><Plus />Add test</Button>} />
      <DataTable fetcher={listLabTests} columns={columns} rowKey={(t) => t.id} filters={filters()} searchPlaceholder="Search test or category" actions={actions} reloadSignal={signal} defaultSort={{ key: 'name', dir: 'asc' }} exportName="kdc-lab-tests" emptyTitle="No tests" />
    </>
  )
}
