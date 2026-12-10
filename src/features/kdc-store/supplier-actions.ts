'use client'
import { GSTIN_INVALID, GSTIN_STRICT, INDIAN_STATES } from '@/lib/india'
import { act } from '@/lib/task'
import type { PurchasingApi, Supplier, SupplierInput } from '@/services/portal/store'
import { confirmAction, openForm } from '@/store/overlay.store'
import { inFlight } from './in-flight'

const PHONE = /^\+?[0-9][0-9 -]{5,14}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Add (no `s`) or edit a supplier in the app-wide form dialog; `done` gets the saved supplier; `api` is the store's (useStoreScope().purchasing). */
export function openSupplierForm(s: Supplier | null, done: (s: Supplier) => void, api: PurchasingApi, house = true) {
  const { createSupplier, updateSupplier } = api
  openForm<SupplierInput>({
    title: s ? `Edit ${s.name}` : 'Add supplier',
    description: s ? s.code : house ? 'A distributor or wholesaler the KDC+ Store buys from.' : 'A distributor or wholesaler your store buys from.',
    fields: [
      { name: 'name', label: 'Name', required: true, full: true, validate: (v) => (String(v).trim().length < 2 ? 'At least 2 characters.' : undefined) },
      { name: 'contactPerson', label: 'Contact person' },
      { name: 'phone', label: 'Phone', required: true, placeholder: '98765 43210 or 040 2345 6789', validate: (v) => (PHONE.test(String(v).trim()) ? undefined : 'A phone number (digits, spaces or dashes).') },
      { name: 'email', label: 'Email', type: 'email', hint: 'Purchase orders can be emailed here.', validate: (v) => (!String(v).trim() || EMAIL.test(String(v).trim()) ? undefined : 'Not an email address.') },
      { name: 'gstin', label: 'GSTIN', placeholder: '36ABCDE1234F1Z5', validate: (v) => (!String(v).trim() || GSTIN_STRICT.test(String(v).trim().toUpperCase()) ? undefined : GSTIN_INVALID) },
      { name: 'dlNumber', label: 'Drug licence no.' },
      { name: 'paymentTermsDays', label: 'Payment terms (days)', type: 'number', min: 0, max: 365, hint: '0 = on delivery.' },
      { name: 'addressLine', label: 'Address', full: true },
      { name: 'city', label: 'City' },
      { name: 'state', label: 'State', type: 'select', options: INDIAN_STATES.map((x) => ({ value: x, label: x })) },
      { name: 'pincode', label: 'PIN code', validate: (v) => (!String(v).trim() || /^[1-9]\d{5}$/.test(String(v).trim()) ? undefined : '6 digits.') },
      { name: 'notes', label: 'Notes', type: 'textarea', full: true, validate: (v) => (String(v).length > 500 ? 'At most 500 characters.' : undefined) },
    ],
    initial: s
      ? { name: s.name, contactPerson: s.contactPerson ?? '', phone: s.phone, email: s.email ?? '', gstin: s.gstin ?? '', dlNumber: s.dlNumber ?? '', paymentTermsDays: s.paymentTermsDays, addressLine: s.addressLine ?? '', city: s.city ?? '', state: s.state ?? undefined, pincode: s.pincode ?? '', notes: s.notes ?? '' }
      : { paymentTermsDays: 0 },
    submitLabel: s ? 'Save' : 'Add supplier',
    onSubmit: async (input) => {
      const v = { ...input, paymentTermsDays: input.paymentTermsDays ?? 0 } // Blank terms = on delivery.
      done(await act(() => inFlight(s ? `supplier:save:${s.code}` : 'supplier:create', () => (s ? updateSupplier(s.code, v) : createSupplier(v))), (r) => (s ? `${r.name} saved` : `${r.name} added (${r.code})`)))
    },
  })
}

/** Inactive suppliers can't get new purchase orders; their history stays. */
export function toggleSupplier(s: Supplier, done: (s: Supplier) => void, api: PurchasingApi) {
  const { updateSupplier } = api
  const deactivate = s.status === 'active'
  confirmAction({
    title: deactivate ? `Deactivate ${s.name}?` : `Activate ${s.name}?`,
    description: deactivate ? 'No new purchase orders can be raised with this supplier. Its purchase orders and receipts are kept.' : 'New purchase orders can be raised with this supplier again.',
    confirmLabel: deactivate ? 'Deactivate' : 'Activate',
    destructive: deactivate,
    onConfirm: async () => done(await act(() => inFlight(`supplier:status:${s.code}`, () => updateSupplier(s.code, { status: deactivate ? 'inactive' : 'active' })), deactivate ? `${s.name} deactivated` : `${s.name} activated`)),
  })
}
