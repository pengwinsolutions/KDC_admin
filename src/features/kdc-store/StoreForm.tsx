'use client'
import { useState } from 'react'
import { toast } from 'sonner'
import { Save, Store } from 'lucide-react'
import { PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { ApiError, errorText } from '@/lib/api/errors'
import { GSTIN_INVALID, GSTIN_STRICT, INDIAN_STATES } from '@/lib/india'
import { createStore, updateStore, type StoreInfo, type StoreInput } from '@/services/portal/store'
import { managesPharmacies } from '@/store/session.store'
import { useStoreCaps } from '../pharmacy-portal/store-scope'

type Values = Record<keyof StoreInput, string>

const KEYS: (keyof StoreInput)[] = ['name', 'legalName', 'gstin', 'licenceNo', 'dlValidUntil', 'pharmacistName', 'pharmacistRegNo', 'phone', 'addressLine', 'locality', 'city', 'pincode', 'state', 'invoicePrefix', 'coverageKm', 'nearExpiryDays', 'minShelfLifeDays', 'defaultReorderLevel']

/** Only who manages pharmacies changes these (the server refuses anyone else). */
const TERMS: readonly (keyof StoreInput)[] = ['name', 'legalName', 'addressLine', 'locality', 'city', 'pincode', 'gstin', 'state', 'invoicePrefix', 'licenceNo', 'dlValidUntil', 'pharmacistName', 'pharmacistRegNo']

const fromStore = (s: StoreInfo | null): Values => {
  const v = Object.fromEntries(KEYS.map((k) => [k, ''])) as Values
  if (!s) return { ...v, name: 'KDC+ Store', nearExpiryDays: '90', minShelfLifeDays: '30', defaultReorderLevel: '10' }
  for (const k of KEYS) v[k] = s[k] === null || s[k] === undefined ? '' : String(s[k])
  return v
}

const intIn = (v: string, lo: number, hi: number) => v === '' || (/^\d+$/.test(v) && Number(v) >= lo && Number(v) <= hi)

/** What the browser can check; the server is the authority. */
function validate(v: Values): Record<string, string> {
  const e: Record<string, string> = {}
  const need = (k: keyof Values, msg = 'Required.') => {
    if (!v[k].trim()) e[k] = msg
  }
  if (v.name.trim().length < 2) e.name = 'At least 2 characters.'
  need('legalName', 'The KDC+ legal entity’s name is required.')
  if (!GSTIN_STRICT.test(v.gstin.trim().toUpperCase())) e.gstin = GSTIN_INVALID
  if (v.licenceNo.trim().length < 5) e.licenceNo = 'The drug licence number is required.'
  need('pharmacistName')
  need('pharmacistRegNo')
  if (!/^[6-9]\d{9}$/.test(v.phone.replace(/\D/g, '').slice(-10))) e.phone = 'A 10-digit mobile number.'
  if (v.addressLine.trim().length < 5) e.addressLine = 'The full address is required.'
  if (v.locality.trim().length < 2) e.locality = 'Required.'
  if (v.city.trim().length < 2) e.city = 'Required.'
  if (!/^[1-9]\d{5}$/.test(v.pincode.trim())) e.pincode = '6 digits.'
  need('state', 'Choose the state (it decides CGST+SGST or IGST).')
  if (!/^[A-Z0-9]{2,5}$/.test(v.invoicePrefix.trim().toUpperCase())) e.invoicePrefix = '2 to 5 capital letters or digits.'
  if (!intIn(v.coverageKm, 1, 50)) e.coverageKm = '1–50 km.'
  if (!intIn(v.nearExpiryDays, 30, 365)) e.nearExpiryDays = '30–365 days.'
  if (!intIn(v.minShelfLifeDays, 0, 365)) e.minShelfLifeDays = '0–365 days.'
  if (!intIn(v.defaultReorderLevel, 0, 100000)) e.defaultReorderLevel = 'Whole packs.'
  return e
}

/** Server field names → this form's (`licenceNo` is the drug licence). */
const serverErrors = (e: unknown) => (e instanceof ApiError ? Object.fromEntries(Object.entries(e.fields).filter(([, m]) => m?.[0]).map(([k, m]) => [k, m[0]])) : {})

function StoreFields({ initial, submitLabel, onSubmit, readOnly }: { initial: StoreInfo | null; submitLabel: string; onSubmit: (v: StoreInput) => Promise<void>; readOnly?: boolean }) {
  const manages = managesPharmacies()
  const [v, setV] = useState<Values>(() => fromStore(initial))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [general, setGeneral] = useState<string | null>(null)
  const set = (k: keyof Values, value: string) => {
    setV((x) => ({ ...x, [k]: value }))
    setErrors((e) => ({ ...e, [k]: '' }))
    setGeneral(null)
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    const problems = validate(v)
    setErrors(problems)
    if (Object.keys(problems).length) {
      setGeneral('Fix the highlighted fields.')
      return
    }
    setBusy(true)
    try {
      await onSubmit(v as StoreInput)
    } catch (e) {
      const fields = serverErrors(e)
      setErrors(fields)
      setGeneral(Object.keys(fields).length ? 'The server found problems: see the highlighted fields.' : errorText(e))
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const field = (k: keyof Values, label: string, props: React.ComponentProps<'input'> & { required?: boolean; hint?: string } = {}) => {
    const { required, hint, className, ...rest } = props
    const id = `store-${k}`
    const err = errors[k] || undefined
    return (
      <div>
        <Label htmlFor={id}>{label}{required ? <span className="text-critical-600"> *</span> : null}</Label>
        <Input id={id} value={v[k]} onChange={(e) => set(k, e.target.value)} disabled={readOnly || busy || (!manages && TERMS.includes(k))} aria-invalid={Boolean(err)} aria-describedby={err ? `${id}-err` : hint ? `${id}-hint` : undefined} className={className} {...rest} />
        {err ? <p id={`${id}-err`} className="mt-1 text-caption text-critical-700">{err}</p> : hint ? <p id={`${id}-hint`} className="mt-1 text-caption text-ink-400">{hint}</p> : null}
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate>
      {general ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{general}</p> : null}
      {!readOnly && !manages ? <p className="mb-4 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600">Name, address, licence, tax and pharmacist details are locked: ask a Pharmacy Admin to change them.</p> : null}
      <Panel title="Seller of record" description="Printed on the KDC+ Store’s medicine invoices and purchase orders.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {field('name', 'Store name', { required: true, maxLength: 120 })}
          {field('legalName', 'Legal name (KDC+ legal entity)', { required: true, maxLength: 160 })}
          {field('gstin', 'GSTIN', { required: true, maxLength: 15, className: 'tnum uppercase', placeholder: '36ABCDE1234F1Z5', onChange: (e) => set('gstin', e.target.value.toUpperCase()) })}
          {field('licenceNo', 'Drug licence no.', { required: true, maxLength: 40 })}
          {field('dlValidUntil', 'Drug licence valid until', { type: 'date', className: 'tnum' })}
          {field('invoicePrefix', 'Invoice prefix', { required: true, maxLength: 5, className: 'tnum uppercase', placeholder: 'KDCS', hint: 'Invoice numbers are <prefix>/<FY>/<00001>.', onChange: (e) => set('invoicePrefix', e.target.value.toUpperCase()) })}
          {field('pharmacistName', 'Registered pharmacist', { required: true, maxLength: 120 })}
          {field('pharmacistRegNo', 'Pharmacist registration no.', { required: true, maxLength: 40 })}
          {field('phone', 'Phone', { required: true, type: 'tel', inputMode: 'numeric', maxLength: 14, placeholder: '98765 43210' })}
        </div>
      </Panel>
      <Panel title="Address" className="mt-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-3">{field('addressLine', 'Address', { required: true, maxLength: 200 })}</div>
          {field('locality', 'Locality', { required: true, maxLength: 120 })}
          {field('city', 'City', { required: true, maxLength: 80 })}
          {field('pincode', 'PIN code', { required: true, inputMode: 'numeric', maxLength: 6, className: 'tnum' })}
          <div>
            <Label htmlFor="store-state">State<span className="text-critical-600"> *</span></Label>
            <Select id="store-state" value={v.state} onValueChange={(x) => set('state', x)} options={INDIAN_STATES.map((s) => ({ value: s, label: s }))} placeholder="Choose the state" ariaLabel="State" invalid={Boolean(errors.state)} disabled={readOnly || busy || !manages} />
            {errors.state ? <p className="mt-1 text-caption text-critical-700">{errors.state}</p> : null}
          </div>
          {field('coverageKm', 'Delivery radius (km)', { type: 'number', min: 1, max: 50, inputMode: 'numeric', className: 'tnum' })}
        </div>
      </Panel>
      <Panel title="Stock rules" className="mt-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {field('nearExpiryDays', 'Near-expiry window (days)', { type: 'number', min: 30, max: 365, className: 'tnum', hint: 'Default 90.' })}
          {field('minShelfLifeDays', 'Minimum shelf life to sell (days)', { type: 'number', min: 0, max: 365, className: 'tnum', hint: 'Shorter-dated batches aren’t sold. Default 30.' })}
          {field('defaultReorderLevel', 'Default reorder level (packs)', { type: 'number', min: 0, max: 100000, className: 'tnum', hint: 'Used when a medicine has no level of its own.' })}
        </div>
      </Panel>
      {!readOnly ? (
        <div className="mt-4 flex justify-end">
          <Button type="submit" disabled={busy}><Save />{busy ? 'Saving…' : submitLabel}</Button>
        </div>
      ) : null}
    </form>
  )
}

/** Shown on every KDC+ Store page until the store exists (GET /admin/store → 404). */
export function StoreSetupScreen({ onDone }: { onDone: () => void }) {
  return (
    <>
      <PageHeader title="Set up the KDC+ Store" description="KDC+’s own pharmacy is invoiced as its own seller. Enter its legal and licence details once; you can change them later in Settings." />
      <div className="mb-4 flex items-start gap-3 rounded-card bg-brand-50 p-4 text-body-sm text-brand-800">
        <Store className="mt-0.5 size-5 shrink-0" aria-hidden />
        <p>After setup you can add suppliers, raise purchase orders, receive stock and fill orders assigned to the KDC+ Store.</p>
      </div>
      <StoreFields
        initial={null}
        submitLabel="Set up the store"
        onSubmit={async (v) => {
          const s = await createStore(v)
          toast.success(`${s.name} is set up`)
          onDone()
        }}
      />
    </>
  )
}

export function StoreSettingsScreen({ store, onSaved }: { store: StoreInfo; onSaved: () => void }) {
  const caps = useStoreCaps()
  return (
    <>
      <PageHeader title="Store settings" description={`${store.code} · seller details and stock rules of the KDC+ Store.`} />
      <StoreFields
        key={JSON.stringify(store)}
        initial={store}
        readOnly={!caps.operate}
        submitLabel="Save settings"
        onSubmit={async (v) => {
          await updateStore(v)
          toast.success('Store settings saved')
          onSaved()
        }}
      />
    </>
  )
}
