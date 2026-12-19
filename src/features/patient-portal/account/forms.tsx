'use client'
/**
 * The account's forms, with the app's fields, rules and wording: the profile (setup and
 * edit), a family member, and a saved address. Field errors show after the first
 * attempt to save; the server's own field errors are shown the same way.
 */
import { useEffect, useState } from 'react'
import { phoneInput } from '@/lib/phone'
import { Loader2, MapPin } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ApiError, errorText } from '@/lib/api/errors'
import type { AddressView } from '@/features/patient-portal/shared/pickers'
import type { MemberView } from '@/services/portal/patient'
import { cn } from '@/lib/utils'
import {
  ADDRESS_LABELS,
  BLOOD_GROUPS,
  GENDERS,
  RELATIONS,
  addAddress,
  addressAt,
  addressOfPincode,
  getAddressAutofill,
  addMember,
  displayBlood,
  dobError,
  emailError,
  holderDobError,
  isMinor,
  minDobIst,
  mobileError,
  nameError,
  normalizeMobile,
  removeMember,
  titleCase,
  todayIst,
  updateAddress,
  updateMember,
  type AddressInput,
  type MemberInput,
  type ProfileInput,
} from '@/services/portal/patient-account'
import { ChoiceChips, ConfirmDialog, Field, discardOk } from '../common'


export const GENDER_OPTIONS = GENDERS.map((g) => ({ value: g, label: titleCase(g) }))
export const BLOOD_OPTIONS = BLOOD_GROUPS.map((b) => ({ value: b, label: displayBlood(b) }))
const RELATION_OPTIONS = RELATIONS.map((r) => ({ value: r, label: titleCase(r) }))
const LABEL_OPTIONS = ADDRESS_LABELS.map((l) => ({ value: l, label: titleCase(l) }))

/** The server's field errors (`errors.name[0]`…), by field. */
export const serverErrors = (e: unknown): Record<string, string> => {
  if (!(e instanceof ApiError)) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(e.fields ?? {})) if (v?.[0]) out[k] = v[0]
  return out
}
const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b)
/** Local rule errors first; the server's own message fills a field with no local error. Empty strings never hide one. */
const mergeErrors = (local: Record<string, string | null>, server: Record<string, string>) => {
  const out: Record<string, string | null> = { ...local }
  for (const [k, v] of Object.entries(server)) if (v && !out[k]) out[k] = v
  return out
}

/* ================================================================ profile */

export function profileErrors(p: ProfileInput, savedDob: string) {
  return { name: nameError(p.name), dob: holderDobError(p.dob, savedDob), gender: p.gender ? null : 'Select your gender', email: emailError(p.email) }
}

/** Name, date of birth, gender, email (and city when editing). */
export function ProfileFields({ value, onChange, errors, withCity }: { value: ProfileInput; onChange: (p: ProfileInput) => void; errors: Record<string, string | null | undefined>; withCity?: boolean }) {
  const set = (k: keyof ProfileInput) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value })
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="pf-name" label="Full name" required error={errors.name} className="sm:col-span-2">
        <Input id="pf-name" className="h-11" value={value.name} onChange={set('name')} placeholder="As per government ID" autoComplete="name" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'pf-name-error' : undefined} maxLength={120} />
      </Field>
      <Field id="pf-dob" label="Date of birth" required error={errors.dob}>
        <Input id="pf-dob" type="date" className="h-11" value={value.dob} max={todayIst()} min={minDobIst()} onChange={set('dob')} aria-invalid={Boolean(errors.dob)} autoComplete="bday" />
      </Field>
      <Field id="pf-gender" label="Gender" required error={errors.gender}>
        <ChoiceChips label="Gender" options={GENDER_OPTIONS} value={value.gender} onChange={(gender) => onChange({ ...value, gender })} invalid={Boolean(errors.gender)} />
      </Field>
      <Field id="pf-email" label="Email address" error={errors.email} hint="For receipts and reports. Optional.">
        <Input id="pf-email" type="email" className="h-11" value={value.email} onChange={set('email')} placeholder="you@example.com" autoComplete="email" aria-invalid={Boolean(errors.email)} />
      </Field>
      {withCity ? (
        <Field id="pf-city" label="City" error={errors.city}>
          <Input id="pf-city" className="h-11" value={value.city ?? ''} onChange={set('city')} placeholder="Hyderabad" autoComplete="address-level2" maxLength={80} />
        </Field>
      ) : null}
      <Field id="pf-blood" label="Blood group" hint="Shown to doctors during emergencies." className="sm:col-span-2">
        <ChoiceChips label="Blood group" options={BLOOD_OPTIONS} value={value.bloodGroup} onChange={(bloodGroup) => onChange({ ...value, bloodGroup })} allowClear />
      </Field>
    </div>
  )
}

/* ================================================================ family member */

const toMemberInput = (m?: MemberView | null): MemberInput => ({
  name: m?.name ?? '',
  relation: m?.relation && m.relation !== 'self' ? m.relation : '',
  dob: m?.dob?.slice(0, 10) ?? '',
  gender: m?.gender ?? '',
  bloodGroup: m?.bloodGroup ?? '',
  mobile: m?.mobile ?? '',
})

/** Add or edit a family member; editing someone else also offers "Remove member". */
export function MemberDialog({ open, member, onClose, onSaved }: { open: boolean; member: MemberView | null; onClose: () => void; onSaved: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      {open ? <MemberDialogBody key={member?.id ?? 'new'} member={member} onClose={onClose} onSaved={onSaved} /> : null}
    </Dialog>
  )
}

function MemberDialogBody({ member, onClose, onSaved }: { member: MemberView | null; onClose: () => void; onSaved: () => void }) {
  const [initial] = useState(() => toMemberInput(member))
  const [v, setV] = useState(initial)
  const [tried, setTried] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(false)
  const isSelf = member?.isSelf ?? false
  const [guardian, setGuardian] = useState(false)
  const dobProblem = isSelf ? holderDobError(v.dob, initial.dob) : dobError(v.dob)
  /** A child's record needs their parent's or guardian's consent, once. */
  const askGuardian = !isSelf && !dobProblem && isMinor(v.dob) && !member?.guardianConsentAt
  const dirty = !same(v, initial) || (askGuardian && guardian)
  const local = {
    name: nameError(v.name),
    relation: isSelf || v.relation ? null : 'Select a relationship',
    dob: dobProblem,
    gender: v.gender ? null : 'Select a gender',
    mobile: mobileError(v.mobile),
    guardianConsent: askGuardian && !guardian ? 'Confirm that you are this child’s parent or legal guardian and consent to KDC+ storing their health information' : null,
  }
  const errors = mergeErrors(tried ? local : {}, server)
  const set = (k: keyof MemberInput, val: string) => {
    setV((x) => ({ ...x, [k]: val }))
    // Drop the server's error for the field being edited, so the local rule's message shows.
    setServer((s) => {
      if (!(k in s)) return s
      const rest = { ...s }
      delete rest[k]
      return rest
    })
  }

  const save = async () => {
    setTried(true)
    if (Object.values(local).some(Boolean)) return
    setBusy(true)
    try {
      if (member) await updateMember(member.id, v, isSelf, askGuardian)
      else await addMember(v, askGuardian)
      toast.success(member ? 'Family member updated' : 'Family member added')
      onSaved()
    } catch (e) {
      setServer(serverErrors(e))
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const close = () => discardOk(dirty) && onClose()

  return (
    <DialogContent
      title={member ? (isSelf ? 'Edit your details' : 'Edit family member') : 'Add family member'}
      description="Each member has their own records, bookings and medical information."
      onEscapeKeyDown={(e) => !discardOk(dirty) && e.preventDefault()}
      onPointerDownOutside={(e) => !discardOk(dirty) && e.preventDefault()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        noValidate
        className="contents"
      >
        <DialogBody className="space-y-4 pb-3">
          <Field id="mb-name" label="Full name" required error={errors.name}>
            <Input id="mb-name" className="h-10" value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="As per government ID" aria-invalid={Boolean(errors.name)} autoFocus maxLength={120} />
          </Field>
          {!isSelf ? (
            <Field id="mb-rel" label="Relationship" required error={errors.relation}>
              <ChoiceChips label="Relationship" options={RELATION_OPTIONS} value={v.relation} onChange={(r) => set('relation', r)} invalid={Boolean(errors.relation)} />
            </Field>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="mb-dob" label="Date of birth" required error={errors.dob}>
              <Input id="mb-dob" type="date" className="h-10" value={v.dob} max={todayIst()} min={minDobIst()} onChange={(e) => set('dob', e.target.value)} aria-invalid={Boolean(errors.dob)} />
            </Field>
            <Field id="mb-gender" label="Gender" required error={errors.gender}>
              <ChoiceChips label="Gender" options={GENDER_OPTIONS} value={v.gender} onChange={(g) => set('gender', g)} invalid={Boolean(errors.gender)} />
            </Field>
          </div>
          {askGuardian ? (
            <div className={cn('rounded-tile p-4 ring-1 ring-inset', errors.guardianConsent ? 'bg-critical-50/50 ring-critical-200' : 'bg-brand-50/50 ring-brand-100')}>
              <label htmlFor="mb-guardian" className="flex cursor-pointer items-start gap-3">
                <Checkbox id="mb-guardian" checked={guardian} onCheckedChange={(c) => { setGuardian(c === true); setServer({}) }} className="mt-0.5" aria-required aria-invalid={Boolean(errors.guardianConsent)} aria-describedby={errors.guardianConsent ? 'mb-guardian-error' : undefined} />
                <span className="text-body-sm text-ink-700">I am this child&rsquo;s parent or legal guardian and I consent to KDC+ storing their health information for their care.</span>
              </label>
              {errors.guardianConsent ? <p id="mb-guardian-error" role="alert" className="mt-2 pl-8 text-caption text-critical-700">{errors.guardianConsent}</p> : null}
            </div>
          ) : null}
          <Field id="mb-blood" label="Blood group" hint="Shown to doctors during emergencies.">
            <ChoiceChips label="Blood group" options={BLOOD_OPTIONS} value={v.bloodGroup} onChange={(b) => set('bloodGroup', b)} allowClear />
          </Field>
          {!isSelf ? (
            <Field id="mb-mobile" label="Mobile number" error={errors.mobile} hint="Optional — used for appointment reminders.">
              <div className="flex items-center rounded-chip ring-1 ring-inset ring-ink-100 focus-within:ring-2 focus-within:ring-brand-500">
                <span className="border-r border-ink-100 px-3 text-body-sm font-semibold text-ink-700">+91</span>
                <Input id="mb-mobile" inputMode="numeric" className="h-10 ring-0 focus:ring-0" value={v.mobile} onChange={(e) => set('mobile', phoneInput(e.target.value))} placeholder="98490 42187" aria-invalid={Boolean(errors.mobile)} />
              </div>
            </Field>
          ) : null}
        </DialogBody>
        <DialogFooter className="justify-between">
          {member && !isSelf ? (
            <Button variant="destructive-soft" onClick={() => setRemoving(true)} disabled={busy}>
              Remove member
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || (Boolean(member) && !dirty)} className="shadow-cta">
              {busy ? <Loader2 className="animate-spin" /> : null}
              {member ? 'Save changes' : 'Add member'}
            </Button>
          </div>
        </DialogFooter>
      </form>
      {member && !isSelf ? (
        <ConfirmDialog
          open={removing}
          onOpenChange={setRemoving}
          title={`Remove ${member.name}?`}
          body="Their profile and medical information are removed from your account. Past bookings and records stay in your history. Someone with upcoming bookings can’t be removed until those are done or cancelled."
          confirmLabel="Yes, remove"
          cancelLabel="Keep member"
          onConfirm={async () => {
            try {
              await removeMember(member.id)
              toast.success('Family member removed')
              setRemoving(false)
              onSaved()
            } catch (e) {
              setRemoving(false)
              toast.error(errorText(e))
            }
          }}
        />
      ) : null}
    </DialogContent>
  )
}

/* ================================================================ address */

const toAddressInput = (a?: AddressView | null, phone = ''): AddressInput => ({
  label: a?.label ?? 'home',
  line: a?.line ?? '',
  area: a?.area ?? '',
  city: a?.city ?? '',
  pincode: a?.pincode ?? '',
  phone: a?.phone ?? phone,
})

/** Add or edit a saved address (used for medicine delivery and home sample collection). */
export function AddressDialog({ open, address, defaultPhone, onClose, onSaved }: { open: boolean; address: AddressView | null; defaultPhone?: string; onClose: () => void; onSaved: (a: AddressView) => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      {open ? <AddressDialogBody key={`${address?.id ?? 'new'}-${defaultPhone ?? ''}`} address={address} defaultPhone={defaultPhone} onClose={onClose} onSaved={onSaved} /> : null}
    </Dialog>
  )
}

function AddressDialogBody({ address, defaultPhone, onClose, onSaved }: { address: AddressView | null; defaultPhone?: string; onClose: () => void; onSaved: (a: AddressView) => void }) {
  const [initial] = useState(() => toAddressInput(address, defaultPhone))
  const [v, setV] = useState(initial)
  const [tried, setTried] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const dirty = !same(v, initial)
  const local = {
    line: v.line.trim().length < 5 ? 'Enter the flat, building and street' : null,
    area: v.area.trim().length < 3 ? 'Enter the area or locality' : null,
    pincode: /^[1-9]\d{5}$/.test(v.pincode) ? null : 'Enter a 6-digit PIN code',
    phone: mobileError(v.phone, true),
    city: null as string | null,
  }
  const errors = mergeErrors(tried ? local : {}, server)
  const set = (k: keyof AddressInput, val: string) => {
    setV((x) => ({ ...x, [k]: val }))
    // Drop the server's error for the field being edited, so the local rule's message shows.
    setServer((s) => {
      if (!(k in s)) return s
      const rest = { ...s }
      delete rest[k]
      return rest
    })
  }
  // As in the app: a PIN code fills an empty city (and the area, when the PIN has just one).
  useEffect(() => {
    if (!/^[1-9]\d{5}$/.test(v.pincode) || v.city.trim()) return
    let live = true
    void (async () => {
      if (!(await getAddressAutofill())) return
      const a = await addressOfPincode(v.pincode)
      if (live) setV((x) => ({ ...x, city: x.city.trim() ? x.city : a.city, area: x.area.trim() || a.areas?.length !== 1 ? x.area : a.areas[0] }))
    })().catch(() => undefined) // the patient types the city in
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.pincode])
  const [locating, setLocating] = useState(false)
  const [located, setLocated] = useState<string | null>(null)
  const locate = async () => {
    setLocating(true)
    setLocated(null)
    try {
      const { coords } = await new Promise<GeolocationPosition>((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 15_000 }))
      const [lat, lng] = [coords.latitude, coords.longitude].map((n) => Math.round(n * 1e6) / 1e6)
      setV((x) => ({ ...x, lat, lng }))
      if (!(await getAddressAutofill())) return setLocated('Location pinned.')
      try {
        const a = await addressAt(lat, lng)
        setV((x) => ({ ...x, line: x.line.trim() ? x.line : a.line, area: a.area || x.area, city: a.city || x.city, pincode: a.pincode || x.pincode }))
        setLocated(`Filled from your location: ${a.formatted}. Check the flat number.`)
      } catch (e) {
        setLocated(`Location pinned. ${errorText(e)}`)
      }
    } catch (e) {
      setLocated((e as GeolocationPositionError).code === 1 ? 'Location access was blocked. Allow it for this site, or type the address.' : 'Couldn’t find your location. Type the address instead.')
    } finally {
      setLocating(false)
    }
  }
  const save = async () => {
    setTried(true)
    if (Object.values(local).some(Boolean)) return
    setBusy(true)
    try {
      const saved = address ? await updateAddress(address.id, v) : await addAddress(v)
      toast.success(address ? 'Address updated' : 'Address saved')
      onSaved(saved)
    } catch (e) {
      setServer(serverErrors(e))
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <DialogContent
      title={address ? 'Edit address' : 'Add an address'}
      description="Used for medicine delivery and home sample collection."
      onEscapeKeyDown={(e) => !discardOk(dirty) && e.preventDefault()}
      onPointerDownOutside={(e) => !discardOk(dirty) && e.preventDefault()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        noValidate
        className="contents"
      >
        <DialogBody className="space-y-4 pb-3">
          <Field id="ad-label" label="Save as">
            <ChoiceChips label="Save as" options={LABEL_OPTIONS} value={v.label} onChange={(l) => set('label', l || 'home')} />
          </Field>
          <button type="button" onClick={() => void locate()} disabled={locating} aria-busy={locating} className="flex w-full items-center gap-3 rounded-tile bg-brand-50 p-3.5 text-left hover:bg-brand-100/60 focus-visible:outline-2 focus-visible:outline-brand-600">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-brand-600">{locating ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <MapPin className="size-4" aria-hidden />}</span>
            <span className="min-w-0">
              <span className="block text-body-sm font-bold text-brand-700">{locating ? 'Finding your location…' : 'Use my current location'}</span>
              <span className="block text-caption text-ink-500" aria-live="polite">{located ?? 'Only when you’re at this address: your medicines come from the pharmacy nearest you.'}</span>
            </span>
          </button>
          <Field id="ad-line" label="Flat, building and street" required error={errors.line}>
            <Input id="ad-line" className="h-10" value={v.line} onChange={(e) => set('line', e.target.value)} placeholder="Flat 302, Lakeview Residency, Road No. 12" autoComplete="street-address" aria-invalid={Boolean(errors.line)} autoFocus maxLength={200} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="ad-area" label="Area or locality" required error={errors.area}>
              <Input id="ad-area" className="h-10" value={v.area} onChange={(e) => set('area', e.target.value)} placeholder="Banjara Hills" aria-invalid={Boolean(errors.area)} maxLength={120} />
            </Field>
            <Field id="ad-city" label="City" error={errors.city}>
              <Input id="ad-city" className="h-10" value={v.city} onChange={(e) => set('city', e.target.value)} placeholder="Hyderabad" autoComplete="address-level2" maxLength={80} />
            </Field>
            <Field id="ad-pin" label="PIN code" required error={errors.pincode}>
              <Input id="ad-pin" inputMode="numeric" className="tnum h-10" value={v.pincode} onChange={(e) => set('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="500034" autoComplete="postal-code" aria-invalid={Boolean(errors.pincode)} />
            </Field>
            <Field id="ad-phone" label="Contact number" required error={errors.phone} hint="The rider or technician calls this number.">
              <Input id="ad-phone" inputMode="numeric" className="tnum h-10" value={v.phone} onChange={(e) => set('phone', normalizeMobile(e.target.value).slice(0, 10))} placeholder="98765 43210" autoComplete="tel-national" aria-invalid={Boolean(errors.phone)} />
            </Field>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => discardOk(dirty) && onClose()} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || (Boolean(address) && !dirty)} className="shadow-cta">
            {busy ? <Loader2 className="animate-spin" /> : null}
            {address ? 'Save changes' : 'Save address'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
