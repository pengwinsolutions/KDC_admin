'use client'
import { Pencil, Pill, Plus, Power, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { errorText } from '@/lib/api/errors'
import { count, humanize, rupee } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { fromDataUrl } from '@/lib/picture'
import { act, fire } from '@/lib/task'
import { MEDICINE_CATEGORIES } from '@/services/reference.service'
import { createMedicine, deleteMedicine, getMedicine, listMedicines, saltsFrom, setMedicinePhoto, updateMedicine, type MedicineInput } from '@/services/medicines.service'
import { confirmAction, openForm, type FieldValue } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import { DOSAGE_FORMS, DRUG_SCHEDULES, GST_RATES, type Medicine } from '@/types'
import { CategoriesPanel } from './CategoriesPanel'

/** Built on render: specialties and categories come from the server in live mode. */
const filters = (): FilterDef[] => [
  { key: 'category', label: 'Categories', options: plainOpts(MEDICINE_CATEGORIES) },
  { key: 'rx', label: 'Rx type', options: [{ value: 'rx', label: 'Prescription' }, { value: 'otc', label: 'OTC' }] },
  { key: 'stock', label: 'Stock', options: [{ value: 'ok', label: 'In stock' }, { value: 'low', label: 'Low stock' }, { value: 'out', label: 'Out of stock' }] },
  { key: 'status', label: 'Statuses', options: opts(['active', 'discontinued']) },
]

/** Stock is what the partner pharmacies hold and can sell (derived on the server), read-only here. */
function stockBadge(m: Medicine) {
  if (m.stock === 0) return <StatusBadge label="Out of stock" tone="danger" />
  if (m.stock < 30) return <StatusBadge label={`Low · ${m.stock}`} tone="pending" />
  return <StatusBadge label={`In stock · ${count(m.stock)}`} tone="success" />
}

const SCHEDULE_LABEL: Record<string, string> = { otc: 'OTC', H: 'Schedule H', H1: 'Schedule H1', X: 'Schedule X', G: 'Schedule G' }
const RX_SCHEDULES = ['H', 'H1', 'X']

const columns: Column<Medicine>[] = [
  { key: 'name', header: 'Medicine', sortable: true, cell: (m) => (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-chip bg-ink-50 text-ink-300">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {m.photoUrl ? <img src={m.photoUrl} alt="" loading="lazy" className="size-full object-cover" /> : <Pill className="size-4" />}
      </span>
      <div className="min-w-0"><div className="truncate font-medium text-ink-800">{m.name}</div><div className="truncate text-caption text-ink-400">{m.generic}</div></div>
    </div>
  ), csv: (m) => m.name },
  { key: 'brand', header: 'Brand', sortable: true, hideBelow: 'lg', cell: (m) => <div className="min-w-0"><div className="truncate">{m.brand}</div>{m.manufacturer ? <div className="truncate text-caption text-ink-400">{m.manufacturer}</div> : null}</div>, csv: (m) => m.brand },
  { key: 'manufacturer', header: 'Manufacturer', csvOnly: true, cell: () => null, csv: (m) => m.manufacturer ?? '' },
  { key: 'category', header: 'Category', sortable: true, hideBelow: 'md', cell: (m) => m.category, csv: (m) => m.category },
  { key: 'pack', header: 'Pack', hideBelow: 'xl', cell: (m) => <div className="min-w-0"><div className="truncate">{m.pack}</div>{m.dosageForm || m.unitsPerPack ? <div className="truncate text-caption text-ink-400">{[m.dosageForm ? humanize(m.dosageForm) : null, m.unitsPerPack ? `${m.unitsPerPack} / pack` : null].filter(Boolean).join(' · ')}</div> : null}</div>, csv: (m) => m.pack },
  { key: 'dosageForm', header: 'Dosage form', csvOnly: true, cell: () => null, csv: (m) => m.dosageForm ?? '' },
  { key: 'unitsPerPack', header: 'Units per pack', csvOnly: true, cell: () => null, csv: (m) => m.unitsPerPack ?? '' },
  { key: 'rx', header: 'Type', hideBelow: 'lg', cell: (m) => <div className="whitespace-nowrap">{m.rx ? 'Rx' : 'OTC'}{m.schedule && m.schedule !== 'otc' ? <div className="text-caption text-ink-400">{SCHEDULE_LABEL[m.schedule]}</div> : null}</div>, csv: (m) => (m.rx ? 'Rx' : 'OTC') },
  { key: 'schedule', header: 'Schedule', csvOnly: true, cell: () => null, csv: (m) => m.schedule ?? '' },
  { key: 'tax', header: 'HSN · GST', hideBelow: 'xl', cell: (m) => (m.hsnCode || (m.gstRate !== null && m.gstRate !== undefined) ? <span className="tnum whitespace-nowrap">{m.hsnCode ?? '—'} · {m.gstRate ?? '—'}%</span> : <StatusBadge label="Tax not set" tone="pending" />), csv: (m) => m.hsnCode ?? '' },
  { key: 'gstRate', header: 'GST %', csvOnly: true, cell: () => null, csv: (m) => m.gstRate ?? '' },
  { key: 'mrp', header: 'MRP', sortable: true, align: 'right', hideBelow: 'md', cell: (m) => rupee(m.mrp), csv: (m) => m.mrp },
  { key: 'price', header: 'Price', sortable: true, align: 'right', cell: (m) => rupee(m.price), csv: (m) => m.price },
  { key: 'stock', header: 'Stock (partners)', sortable: true, cell: stockBadge, csv: (m) => m.stock },
  { key: 'status', header: 'Status', sortable: true, hideBelow: 'md', cell: (m) => <StatusBadge status={m.status} />, csv: (m) => m.status },
]

type MedicineForm = Omit<MedicineInput, 'gstRate' | 'dosageForm' | 'schedule' | 'salts' | 'strength' | 'about' | 'sideEffects' | 'photoUrl'> & { photoUrl: string; gstRate: string; dosageForm: string; schedule: string; salts: string; strength: string; about: string; sideEffects: string }

/** "a, b" → ['a', 'b'] (salts); one side effect per line. */
const listOf = (v: unknown, sep: RegExp) => String(v ?? '').split(sep).map((x) => x.trim()).filter(Boolean)
const SALT_SEP = /\s*,\s*/
const LINE_SEP = /\r?\n/
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/** The salts to save: as typed; blank (or untouched ones that were read from a changed composition) → read from the composition. */
function saltsToSave(typed: string[], generic: string, m?: Medicine): string[] {
  const before = m?.salts ?? []
  if (m && typed.length && same(typed, before) && generic !== m.generic && same(before, saltsFrom(m.generic))) return saltsFrom(generic).length ? saltsFrom(generic) : before
  return typed.length ? typed : saltsFrom(generic)
}

const NOT_SET = { value: '', label: 'Not set' }

export function MedicinesScreen() {
  const [signal, reload] = useReloader()
  const canEdit = can('pharmacy.edit')

  const form = (m?: Medicine) =>
    openForm<MedicineForm>({
      title: m ? `Edit ${m.name}` : 'Add medicine',
      description: 'Stock isn’t set here: it is what the partner pharmacies hold, from the stock they receive.',
      fields: [
        { name: 'photoUrl', label: 'Picture', type: 'image', full: true, hint: 'A photo of the pack, shown to patients. Without one the app shows a generic pack.' },
        { name: 'name', label: 'Name', required: true, full: true },
        { name: 'generic', label: 'Generic / composition', required: true, full: true },
        {
          name: 'salts',
          label: 'Active ingredients (salts)',
          full: true,
          placeholder: 'Read from the composition when blank',
          hint: 'Comma-separated, without strengths. Used for search and the patients’ allergy check.',
          validate: (v, all) => {
            const salts = listOf(v, SALT_SEP)
            if (!salts.length) return saltsFrom(String(all.generic ?? '')).length ? undefined : 'Enter the active ingredients: none could be read from the composition.'
            if (salts.length > 10) return 'Up to 10 ingredients.'
            return salts.some((x) => x.length < 2 || x.length > 60) ? 'Each ingredient is 2–60 characters.' : undefined
          },
        },
        { name: 'strength', label: 'Strength', placeholder: 'e.g. 500 mg', hint: 'Shown in the doctors’ prescription composer.', validate: (v) => (String(v ?? '').trim().length > 60 ? 'Up to 60 characters.' : undefined) },
        { name: 'brand', label: 'Brand', required: true },
        { name: 'manufacturer', label: 'Manufacturer', placeholder: 'e.g. Sun Pharma' },
        { name: 'category', label: 'Category', type: 'select', required: true, options: plainOpts(MEDICINE_CATEGORIES) },
        { name: 'pack', label: 'Pack size', required: true, placeholder: 'Strip of 15 tablets' },
        { name: 'dosageForm', label: 'Dosage form', type: 'select', options: [NOT_SET, ...opts(DOSAGE_FORMS)] },
        { name: 'unitsPerPack', label: 'Units per pack', type: 'number', min: 0, max: 1000, hint: 'Tablets, ml… in one pack (blank: not set). Stock is counted in packs.' },
        { name: 'hsnCode', label: 'HSN code', placeholder: '30049099', validate: (v) => (String(v).trim() && !/^\d{4,8}$/.test(String(v).trim()) ? 'HSN is 4 to 8 digits.' : undefined) },
        { name: 'gstRate', label: 'GST rate', type: 'select', options: [NOT_SET, ...GST_RATES.map((r) => ({ value: String(r), label: `${r}%` }))] },
        // Checkout decides Rx from the switch alone: Schedule H, H1 and X medicines must have it on (as the import forces).
        { name: 'schedule', label: 'Drug schedule', type: 'select', options: [NOT_SET, ...DRUG_SCHEDULES.map((s) => ({ value: s, label: SCHEDULE_LABEL[s] }))], validate: (v, all) => (RX_SCHEDULES.includes(String(v ?? '')) && !all.rx ? `${SCHEDULE_LABEL[String(v)]} medicines need “Prescription required” on.` : undefined) },
        { name: 'mrp', label: 'MRP (₹)', type: 'number', required: true, min: 1 },
        { name: 'price', label: 'Selling price (₹)', type: 'number', required: true, min: 1, validate: (v, all) => (Number(v) > Number(all.mrp) ? 'Selling price cannot exceed MRP.' : undefined) },
        { name: 'status', label: 'Status', type: 'select', required: true, options: opts(['active', 'discontinued']) },
        { name: 'rx', label: 'Prescription required', type: 'switch' },
        { name: 'about', label: 'About', type: 'textarea', full: true, hint: 'The patient app’s product page.', validate: (v) => (String(v ?? '').trim().length > 1000 ? 'Up to 1,000 characters.' : undefined) },
        {
          name: 'sideEffects',
          label: 'Side effects',
          type: 'textarea',
          full: true,
          hint: 'One per line, up to 15.',
          validate: (v) => {
            const items = listOf(v, LINE_SEP)
            if (items.length > 15) return 'Up to 15 side effects.'
            return items.some((x) => x.length < 2 || x.length > 120) ? 'Each side effect is 2–120 characters.' : undefined
          },
        },
      ],
      initial: m
        ? ({ ...m, hsnCode: m.hsnCode ?? '', manufacturer: m.manufacturer ?? '', gstRate: m.gstRate === null || m.gstRate === undefined ? '' : String(m.gstRate), dosageForm: m.dosageForm ?? '', schedule: m.schedule ?? '', unitsPerPack: m.unitsPerPack ?? '', salts: (m.salts ?? []).join(', '), strength: m.strength ?? '', about: m.about ?? '', sideEffects: (m.sideEffects ?? []).join('\n') } as Record<string, FieldValue>)
        : { status: 'active', rx: false },
      submitLabel: m ? 'Save changes' : 'Add medicine',
      onSubmit: async (v) => {
        const { salts: saltsText, strength, about, sideEffects: sideEffectsText, photoUrl, ...rest } = v
        // Salts, strength, about and side effects: sent when new or changed (an edit leaves the stored ones alone otherwise).
        const salts = saltsToSave(listOf(saltsText, SALT_SEP), v.generic, m)
        const sideEffects = listOf(sideEffectsText, LINE_SEP)
        const extras: Partial<MedicineInput> = {}
        if (salts.length && !(m && same(salts, m.salts ?? []))) extras.salts = salts
        if ((strength || m) && strength !== (m?.strength ?? '')) extras.strength = strength
        if ((about || m) && about !== (m?.about ?? '')) extras.about = about
        if ((sideEffects.length || m) && !same(sideEffects, m?.sideEffects ?? [])) extras.sideEffects = sideEffects
        const input: MedicineInput = {
          ...rest,
          ...extras,
          gstRate: v.gstRate === '' ? null : Number(v.gstRate),
          dosageForm: (v.dosageForm || null) as MedicineInput['dosageForm'],
          schedule: (v.schedule || null) as MedicineInput['schedule'],
          unitsPerPack: v.unitsPerPack ? Number(v.unitsPerPack) : null,
          hsnCode: v.hsnCode || null,
          manufacturer: v.manufacturer || null,
        }
        const saved = await act(() => (m ? updateMedicine(m.id, input) : createMedicine(input)), m ? 'Medicine updated' : 'Medicine added')
        // The medicine is saved by now: a picture that fails must not keep the form open, or "Add" again would add it twice.
        if (photoUrl !== (m?.photoUrl ?? '')) {
          await setMedicinePhoto(saved.id, photoUrl ? fromDataUrl(photoUrl) : null).catch((e) => toast.error(`${saved.name} was saved, but its picture wasn’t: ${errorText(e)} Edit it to try again.`))
        }
        reload()
      },
    })

  /** The detail adds the product page text (about, side effects) the list doesn't carry. */
  const edit = async (m: Medicine) => form(await getMedicine(m.id).catch(() => m))

  const remove = (m: Medicine) =>
    confirmAction({ title: `Delete ${m.name}?`, description: 'It will be removed from the catalogue.', confirmLabel: 'Delete', destructive: true, onConfirm: async () => { await act(() => deleteMedicine(m.id), 'Medicine deleted'); reload() } })

  const actions = (m: Medicine): RowAction[] =>
    canEdit
      ? [
          { label: 'Edit', icon: Pencil, onSelect: () => void edit(m) },
          { label: m.status === 'active' ? 'Discontinue' : 'Reactivate', icon: Power, onSelect: () => fire(() => updateMedicine(m.id, { status: m.status === 'active' ? 'discontinued' : 'active' }), 'Medicine updated', reload) },
          { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => remove(m) },
        ]
      : []

  return (
    <>
      <PageHeader title="Medicines" description="The KDC+ pharmacy catalogue. Stock is the total the partner pharmacies can sell." actions={canEdit ? <Button onClick={() => form()}><Plus />Add medicine</Button> : undefined} />
      <Tabs defaultValue="catalogue">
        <TabsList>
          <TabsTrigger value="catalogue">Catalogue</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
        </TabsList>
        <TabsContent value="catalogue">
          <DataTable
            fetcher={listMedicines}
            columns={columns}
            rowKey={(m) => m.id}
            filters={filters()}
            searchPlaceholder="Search name, generic, brand"
            actions={canEdit ? actions : undefined}
            reloadSignal={signal}
            defaultSort={{ key: 'name', dir: 'asc' }}
            exportName="kdc-medicines"
            emptyTitle="No medicines"
          />
        </TabsContent>
        <TabsContent value="categories">
          <CategoriesPanel canEdit={canEdit} onChanged={reload} />
        </TabsContent>
      </Tabs>
    </>
  )
}
