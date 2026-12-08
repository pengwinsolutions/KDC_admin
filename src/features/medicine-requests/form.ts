import type { FieldValue, FormField } from '@/store/overlay.store'
import { DOSAGE_FORMS, DRUG_SCHEDULES, GST_RATES, type MedicineDetails } from '@/services/medicine-requests.service'

const SCHEDULE_LABEL: Record<string, string> = { otc: 'OTC (no schedule)', H: 'Schedule H', H1: 'Schedule H1', X: 'Schedule X', G: 'Schedule G' }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const len = (min: number, max: number) => (v: FieldValue) => {
  const n = String(v ?? '').trim().length
  return n < min ? `At least ${min} characters.` : n > max ? `At most ${max} characters.` : undefined
}

/** The fields of a new medicine, for the pharmacy's request and KDC+'s review. */
export function medicineFields(categories: { slug: string; name: string }[], withNote?: { label: string; placeholder: string }): FormField[] {
  return [
    { name: 'name', label: 'Medicine name', required: true, placeholder: 'e.g. Shelcal 500 Tablet', validate: len(2, 120) },
    { name: 'brand', label: 'Brand', required: true, placeholder: 'e.g. Torrent', validate: len(2, 80) },
    { name: 'generic', label: 'Composition', required: true, full: true, placeholder: 'e.g. Calcium carbonate 1250 mg + Vitamin D3 250 IU', validate: len(2, 200) },
    { name: 'salts', label: 'Active ingredients', required: true, full: true, hint: 'Separate with commas (used for search and allergy checks).', placeholder: 'e.g. Calcium carbonate, Vitamin D3', validate: (v) => (String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean).length ? undefined : 'At least one ingredient.') },
    { name: 'manufacturer', label: 'Manufacturer', placeholder: 'e.g. Torrent Pharmaceuticals Ltd' },
    { name: 'pack', label: 'Pack', required: true, placeholder: 'e.g. Strip of 15 tablets', validate: len(2, 80) },
    { name: 'strength', label: 'Strength', placeholder: 'e.g. 500 mg' },
    { name: 'dosageForm', label: 'Dosage form', type: 'select', options: DOSAGE_FORMS.map((d) => ({ value: d, label: cap(d) })) },
    { name: 'unitsPerPack', label: 'Units per pack', type: 'number', min: 1, max: 1000 },
    { name: 'category', label: 'Category', type: 'select', required: true, options: categories.map((c) => ({ value: c.slug, label: c.name })) },
    { name: 'mrp', label: 'MRP (₹)', type: 'number', required: true, min: 1, max: 1_000_000, hint: 'As printed on the pack.' },
    { name: 'price', label: 'Selling price (₹)', type: 'number', required: true, min: 1, max: 1_000_000, validate: (v, all) => (Number(v) > Number(all.mrp) ? 'Can’t be more than the MRP.' : undefined) },
    { name: 'gstRate', label: 'GST rate', type: 'select', options: GST_RATES.map((g) => ({ value: String(g), label: `${g}%` })) },
    { name: 'hsnCode', label: 'HSN code', placeholder: 'e.g. 30049099', validate: (v) => (v && !/^\d{4,8}$/.test(String(v)) ? '4 to 8 digits.' : undefined) },
    { name: 'schedule', label: 'Drug schedule', type: 'select', options: DRUG_SCHEDULES.map((s) => ({ value: s, label: SCHEDULE_LABEL[s] ?? s })) },
    { name: 'rxRequired', label: 'Prescription required', type: 'switch' },
    ...(withNote ? [{ name: 'note', label: withNote.label, type: 'textarea' as const, full: true, placeholder: withNote.placeholder, validate: (v: FieldValue) => (String(v ?? '').length > 500 ? 'At most 500 characters.' : undefined) }] : []),
  ]
}

/** Form values → the API body (blank optional fields left out). */
export function toDetails(v: Record<string, FieldValue>): MedicineDetails {
  const s = (k: string) => (String(v[k] ?? '').trim() || undefined) as string | undefined
  const n = (k: string) => (v[k] === '' || v[k] === null || v[k] === undefined ? undefined : Number(v[k]))
  return {
    name: s('name')!,
    brand: s('brand')!,
    generic: s('generic')!,
    salts: String(v.salts ?? '').split(',').map((x) => x.trim()).filter(Boolean),
    manufacturer: s('manufacturer'),
    pack: s('pack')!,
    strength: s('strength'),
    dosageForm: s('dosageForm'),
    unitsPerPack: n('unitsPerPack'),
    category: s('category')!,
    mrp: Number(v.mrp),
    price: Number(v.price),
    gstRate: n('gstRate'),
    hsnCode: s('hsnCode'),
    schedule: s('schedule'),
    rxRequired: Boolean(v.rxRequired),
  }
}

/** A request's details → the form's initial values. */
export function toInitial(d: Partial<MedicineDetails>): Record<string, FieldValue | undefined> {
  return {
    name: d.name,
    brand: d.brand,
    generic: d.generic,
    salts: (d.salts ?? []).join(', '),
    manufacturer: d.manufacturer ?? undefined,
    pack: d.pack,
    strength: d.strength ?? undefined,
    dosageForm: d.dosageForm ?? undefined,
    unitsPerPack: d.unitsPerPack ?? undefined,
    category: d.category,
    mrp: d.mrp,
    price: d.price,
    gstRate: d.gstRate === null || d.gstRate === undefined ? undefined : String(d.gstRate),
    hsnCode: d.hsnCode ?? undefined,
    schedule: d.schedule ?? undefined,
    rxRequired: Boolean(d.rxRequired),
  }
}
