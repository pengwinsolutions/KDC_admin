'use client'
import { useRouter } from 'next/navigation'
import { Eye, Plus, Power } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useReloader } from '@/hooks/useReloader'
import { date } from '@/lib/format'
import { GSTIN_INVALID, GSTIN_STRICT, INDIAN_STATES, notExpired } from '@/lib/india'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { listLabs } from '@/services/labs.service'
import { createLab, updateLab, type LabDetail } from '@/services/portal/labs'
import { CITIES } from '@/services/reference.service'
import { confirmAction, openForm, type FieldValue, type FormField } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Lab } from '@/types'

const filters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: opts(['active', 'inactive']) },
  { key: 'city', label: 'Cities', options: plainOpts(CITIES.map((c) => c.city)) },
  { key: 'homeCollection', label: 'Collection', options: [{ value: 'true', label: 'Home collection' }, { value: 'false', label: 'Lab visit only' }] },
]

/** "9000022331" → "+91 90000 22331" (the form's phone format). */
const phoneIn = (p: string | null | undefined) => {
  const d = (p ?? '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '')
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : (p ?? '')
}
const optionalNumber = (min: number, max: number, label: string) => (v: FieldValue) => {
  const s = String(v ?? '').trim()
  if (!s) return undefined
  const n = Number(s)
  return Number.isFinite(n) && n >= min && n <= max ? undefined : `${label} must be between ${min} and ${max}.`
}

/** "MC-2184" as printed on the certificate, or already "NABL MC-2184": the server stores the prefixed form. */
export const nablNo = (v: string) => (v ? `NABL ${v.trim().replace(/^NABL\s+/i, '').toUpperCase()}` : v)

const FIELDS: FormField[] = [
  { name: 'name', label: 'Lab name', required: true, full: true },
  { name: 'legalName', label: 'Legal name (invoice seller)', placeholder: 'Defaults to the lab name', full: true },
  { name: 'city', label: 'City', type: 'select', required: true, options: plainOpts(CITIES.map((c) => c.city)) },
  { name: 'locality', label: 'Locality', required: true },
  { name: 'addressLine', label: 'Address', full: true },
  { name: 'pincode', label: 'Pincode', validate: (v) => (!String(v).trim() || /^[1-9]\d{5}$/.test(String(v).trim()) ? undefined : 'Pincode is 6 digits.') },
  { name: 'state', label: 'State', type: 'select', options: plainOpts([...INDIAN_STATES]) },
  { name: 'nablNo', label: 'NABL certificate no.', required: true, placeholder: 'NABL MC-1234', validate: (v) => (/^(NABL )?MC-\d{3,5}$/i.test(String(v).trim()) ? undefined : 'Use the certificate number, like MC-1234.') },
  { name: 'nablExpiry', label: 'NABL expiry', type: 'date', required: true, validate: notExpired() },
  { name: 'gstin', label: 'GSTIN', placeholder: 'Optional (diagnostics are GST-exempt)', validate: (v) => (!String(v).trim() || GSTIN_STRICT.test(String(v).trim().toUpperCase()) ? undefined : GSTIN_INVALID) },
  { name: 'invoicePrefix', label: 'Invoice prefix', placeholder: 'Default: L + code suffix', hint: '2–5 capital letters or digits: <prefix>/<FY>/00001.', validate: (v) => (!String(v).trim() || /^[A-Z0-9]{2,5}$/.test(String(v).trim()) ? undefined : '2 to 5 capital letters or digits.') },
  { name: 'contactPerson', label: 'Contact person' },
  { name: 'phone', label: 'Phone', type: 'tel', required: true },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'commissionPct', label: 'Commission (%)', placeholder: 'Platform default', hint: 'Blank uses the platform’s diagnostics rate.', validate: optionalNumber(0, 40, 'Commission') },
  { name: 'cutoffMinutes', label: 'Booking cut-off (minutes)', placeholder: '60', hint: 'Windows close this long before they start (up to 1440).', validate: optionalNumber(0, 1440, 'Cut-off') },
  { name: 'defaultSlotCapacity', label: 'Bookings per window', placeholder: '6', hint: 'Home collections and lab visits together.', validate: optionalNumber(0, 200, 'Capacity') },
  { name: 'lat', label: 'Latitude', placeholder: '17.4000', validate: optionalNumber(-90, 90, 'Latitude') },
  { name: 'lng', label: 'Longitude', placeholder: '78.4800', validate: optionalNumber(-180, 180, 'Longitude') },
  { name: 'status', label: 'Status', type: 'select', required: true, options: opts(['active', 'inactive']) },
  { name: 'homeCollection', label: 'Home collection available', type: 'switch', full: true },
]

type FormValues = Record<string, FieldValue>

/** Form values → the create/update body. On update, blanks clear the nullable fields; on create they're left out. */
function body(v: FormValues, editing: LabDetail | null) {
  const s = (k: string) => String(v[k] ?? '').trim()
  const out: Record<string, unknown> = { name: s('name'), city: s('city'), locality: s('locality'), nablNo: nablNo(s('nablNo')), nablExpiry: s('nablExpiry'), phone: s('phone'), status: s('status'), homeCollection: Boolean(v.homeCollection) }
  // Blanked on edit: send null so the stored value is cleared (the server accepts null for these).
  const before = (editing ?? {}) as unknown as Record<string, unknown>
  const had = (k: string) => before[k] !== null && before[k] !== undefined && before[k] !== ''
  if (s('invoicePrefix')) out.invoicePrefix = s('invoicePrefix')
  for (const k of ['legalName', 'addressLine', 'pincode', 'state', 'contactPerson', 'gstin', 'email']) if (s(k)) out[k] = s(k)
  else if (had(k)) out[k] = null
  for (const k of ['cutoffMinutes', 'defaultSlotCapacity']) if (s(k)) out[k] = Number(s(k))
  for (const k of ['lat', 'lng']) if (s(k)) out[k] = Number(s(k))
  else if (had(k)) out[k] = null
  if (s('commissionPct')) out.commissionPct = Number(s('commissionPct'))
  else if (editing && editing.commissionPct !== null) out.commissionPct = null
  return out
}

/** Add or edit a partner lab (all fields; the new ones are optional). */
export function labForm(lab: LabDetail | null, done: (l: LabDetail) => void) {
  const str = (x: unknown) => (x === null || x === undefined ? '' : String(x))
  openForm<FormValues>({
    title: lab ? `Edit ${lab.name}` : 'Add partner lab',
    description: lab ? undefined : 'Prices, signatories, service areas and capacity are set on the lab’s page after this.',
    fields: lab ? FIELDS.map((f) => (f.name === 'nablExpiry' ? { ...f, validate: notExpired(lab.nabl.expiry) } : f)) : FIELDS,
    initial: lab
      ? { name: lab.name, legalName: str(lab.legalName), city: lab.city, locality: lab.locality, addressLine: str(lab.addressLine), pincode: str(lab.pincode), state: str(lab.state), nablNo: lab.nabl.number, nablExpiry: lab.nabl.expiry.slice(0, 10), gstin: str(lab.gstin), invoicePrefix: lab.invoicePrefix, contactPerson: str(lab.contactPerson), phone: phoneIn(lab.phone), email: str(lab.email), commissionPct: str(lab.commissionPct), cutoffMinutes: String(lab.cutoffMinutes), defaultSlotCapacity: String(lab.defaultSlotCapacity), lat: str(lab.lat), lng: str(lab.lng), status: lab.status, homeCollection: lab.homeCollection }
      : { status: 'active', homeCollection: true },
    submitLabel: lab ? 'Save changes' : 'Add lab',
    onSubmit: async (v) => done(await act(() => (lab ? updateLab(lab.code, body(v, lab)) : createLab(body(v, null))), lab ? 'Lab updated' : 'Lab added')),
  })
}

const columns: Column<Lab>[] = [
  { key: 'name', header: 'Lab', sortable: true, cell: (l) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{l.name}</div><div className="truncate text-caption text-ink-400">{l.locality}, {l.city}</div></div>, csv: (l) => l.name },
  { key: 'id', header: 'Code', hideBelow: 'lg', cell: (l) => <span className="tnum text-ink-500">{l.id}</span>, csv: (l) => l.id },
  { key: 'nabl', header: 'NABL no.', hideBelow: 'md', cell: (l) => <span className="tnum whitespace-nowrap text-ink-500">{l.nabl}</span>, csv: (l) => l.nabl },
  { key: 'nablExpiry', header: 'NABL expiry', sortable: true, hideBelow: 'lg', cell: (l) => <span className="whitespace-nowrap">{date(l.nablExpiry)}</span>, csv: (l) => l.nablExpiry.slice(0, 10) },
  { key: 'tests', header: 'Tests priced', sortable: true, align: 'right', hideBelow: 'md', cell: (l) => l.tests, csv: (l) => l.tests },
  { key: 'homeCollection', header: 'Home', hideBelow: 'xl', cell: (l) => (l.homeCollection ? 'Yes' : 'No'), csv: (l) => (l.homeCollection ? 'Yes' : 'No') },
  { key: 'status', header: 'Status', sortable: true, cell: (l) => <StatusBadge status={l.status} />, csv: (l) => l.status },
]

/** Labs → Partner labs. */
export function PartnersScreen() {
  const router = useRouter()
  const [signal, reload] = useReloader()
  const edit = can('labs.edit')
  const openLab = (code: string) => router.push(`/labs/partners/${encodeURIComponent(code)}`)
  const actions = (l: Lab): RowAction[] => [
    { label: 'Open', icon: Eye, onSelect: () => openLab(l.id) },
    ...(edit
      ? [
          l.status === 'active'
            ? { label: 'Deactivate', icon: Power, destructive: true, onSelect: () => confirmAction({ title: `Deactivate ${l.name}?`, description: 'The lab stops getting new bookings until it is activated again. Existing bookings carry on.', confirmLabel: 'Deactivate', destructive: true, onConfirm: async () => { await act(() => updateLab(l.id, { status: 'inactive' }), 'Lab deactivated'); reload() } }) }
            : { label: 'Activate', icon: Power, onSelect: () => fire(() => updateLab(l.id, { status: 'active' }), 'Lab activated', reload) },
        ]
      : []),
  ]
  return (
    <>
      <PageHeader title="Partner labs" description="NABL labs: seller details, prices, pathologists, where they collect and how many per window." actions={edit ? <Button onClick={() => labForm(null, (l) => openLab(l.code))}><Plus />Add lab</Button> : undefined} />
      <DataTable fetcher={listLabs} columns={columns} rowKey={(l) => l.id} filters={filters} searchPlaceholder="Search lab, city, NABL number" onRowClick={(l) => openLab(l.id)} actions={actions} reloadSignal={signal} defaultSort={{ key: 'name', dir: 'asc' }} exportName="kdc-labs" emptyTitle="No partner labs" />
    </>
  )
}
