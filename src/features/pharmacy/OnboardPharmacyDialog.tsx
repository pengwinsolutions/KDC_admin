'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Sparkles, Store, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { ApiError, errorText } from '@/lib/api/errors'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { onboardPharmacy, type OnboardResult } from '@/services/pharmacy.service'
import { CITIES } from '@/services/reference.service'
import { managesPharmacies } from '@/store/session.store'
import { passwordProblems } from '../auth/PasswordStrength'
import { generatePassword } from './StaffManager'
import { mobileDigits } from './StaffList'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const MOBILE = /^[6-9]\d{9}$/

type Values = { name: string; city: string; commissionPct: string; ownerName: string; ownerEmail: string; ownerMobile: string; password: string }
type Key = keyof Values
const EMPTY: Values = { name: '', city: '', commissionPct: '', ownerName: '', ownerEmail: '', ownerMobile: '', password: '' }

/** The server's field names (owner.email…) → this form's. */
const FIELD: Record<string, Key> = { name: 'name', city: 'city', commissionPct: 'commissionPct', 'owner.name': 'ownerName', 'owner.email': 'ownerEmail', 'owner.mobile': 'ownerMobile', password: 'password', ownerName: 'ownerName', ownerEmail: 'ownerEmail', ownerMobile: 'ownerMobile', email: 'ownerEmail', mobile: 'ownerMobile' }

function validate(v: Values): Partial<Record<Key, string>> {
  const e: Partial<Record<Key, string>> = {}
  if (v.name.trim().length < 2) e.name = 'The store’s name, at least 2 characters.'
  const c = v.commissionPct.trim()
  if (c && (!/^\d+(\.\d{1,2})?$/.test(c) || Number(c) > 40)) e.commissionPct = '0–40 %, or blank for the platform default.'
  if (v.ownerName.trim().length < 2) e.ownerName = 'The owner’s full name is required.'
  if (!EMAIL.test(v.ownerEmail.trim())) e.ownerEmail = v.ownerEmail.trim() ? 'Enter a valid email address.' : 'The owner’s email is required: it is their user ID.'
  if (v.ownerMobile.trim() && !MOBILE.test(mobileDigits(v.ownerMobile))) e.ownerMobile = 'A 10-digit mobile number.'
  if (v.password) {
    const p = passwordProblems(v.password, { email: v.ownerEmail.trim(), mobile: mobileDigits(v.ownerMobile) })[0]
    if (p) e.password = p
  }
  return e
}

/**
 * "Onboard a pharmacy": KDC+ creates only the store (trading name, city, its commission) and the
 * owner's login. The pharmacy enters its legal, licence, contact and location details itself in
 * the Partner portal, uploads its documents and submits them for review.
 */
export function OnboardPharmacyDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (r: OnboardResult) => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      {open ? <OnboardForm onClose={onClose} onCreated={onCreated} /> : null}
    </Dialog>
  )
}

function OnboardForm({ onClose, onCreated }: { onClose: () => void; onCreated: (r: OnboardResult) => void }) {
  const [v, setV] = useState<Values>(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({})
  const [general, setGeneral] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const dirty = (Object.keys(EMPTY) as Key[]).some((k) => v[k] !== EMPTY[k])
  const set = (k: Key, value: string) => {
    setV((x) => ({ ...x, [k]: value }))
    setErrors((e) => ({ ...e, [k]: undefined }))
    setGeneral(null)
  }
  const close = () => {
    if (busy) return
    if (dirty && !window.confirm('Discard this pharmacy?')) return
    onClose()
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (busy) return
    const problems = validate(v)
    setErrors(problems)
    const first = Object.keys(problems)[0]
    if (first) {
      document.getElementById(`onboard-${first}`)?.focus()
      return
    }
    setBusy(true)
    try {
      const r = await act(
        () =>
          onboardPharmacy({
            name: v.name.trim(),
            city: v.city || undefined,
            commissionPct: v.commissionPct.trim() ? Number(v.commissionPct) : null,
            owner: { name: v.ownerName.trim(), email: v.ownerEmail.trim().toLowerCase(), mobile: mobileDigits(v.ownerMobile) || undefined },
            password: v.password || undefined,
          }),
        (x) => `${x.pharmacy.name} added as ${x.pharmacy.id}. The owner’s login is ready.`,
      )
      onCreated(r)
    } catch (e) {
      if (e instanceof ApiError) {
        const inline: Partial<Record<Key, string>> = {}
        for (const [k, m] of Object.entries(e.fields)) if (FIELD[k] && m?.[0]) inline[FIELD[k]] = m[0]
        setErrors(inline)
        setGeneral(Object.keys(inline).length ? null : errorText(e))
      } else setGeneral(errorText(e))
      setBusy(false)
    }
  }

  const field = (k: Key, label: string, props: React.ComponentProps<'input'> & { required?: boolean; hint?: string; span?: boolean } = {}) => {
    const { required, hint, span, className, ...rest } = props
    const id = `onboard-${k}`
    const err = errors[k]
    return (
      <div className={cn(span && 'sm:col-span-2')}>
        <Label htmlFor={id}>
          {label}
          {required ? <span className="text-critical-600"> *</span> : null}
        </Label>
        <Input id={id} value={v[k]} onChange={(e) => set(k, e.target.value)} disabled={busy} aria-invalid={Boolean(err)} aria-describedby={err || hint ? `${id}-help` : undefined} className={className} autoComplete="off" {...rest} />
        {err ? <p id={`${id}-help`} className="mt-1 text-caption text-critical-700">{err}</p> : hint ? <p id={`${id}-help`} className="mt-1 text-caption text-ink-400">{hint}</p> : null}
      </div>
    )
  }

  const cities: string[] = CITIES.map((c) => c.city)

  return (
    <DialogContent
      title="Onboard a pharmacy"
      description="Create the store and its owner’s login. The pharmacy enters its legal, licence, address and location details itself, uploads its documents and sends them to KDC+ for review."
      className="max-w-2xl"
      onInteractOutside={(e) => dirty && e.preventDefault()}
    >
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="space-y-5">
          <section aria-labelledby="onboard-store">
            <h3 id="onboard-store" className="mb-2 flex items-center gap-2 text-body-sm font-semibold text-ink-800"><Store className="size-4 text-ink-400" />Store</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {field('name', 'Pharmacy name', { required: true, maxLength: 120, span: true, placeholder: 'e.g. Sri Sai Medicals, Kukatpally', hint: 'The trading name patients see. The pharmacy adds its legal name.' })}
              <div>
                <Label htmlFor="onboard-city">City</Label>
                <Select id="onboard-city" value={v.city} onValueChange={(x) => set('city', x)} options={[{ value: '', label: 'Let the pharmacy choose' }, ...cities.map((c) => ({ value: c, label: c }))]} placeholder="Optional" ariaLabel="City" invalid={Boolean(errors.city)} disabled={busy} />
                {errors.city ? <p className="mt-1 text-caption text-critical-700">{errors.city}</p> : <p className="mt-1 text-caption text-ink-400">Optional: they confirm it with their address.</p>}
              </div>
              {field('commissionPct', 'KDC+ commission (%)', { type: 'number', min: 0, max: 40, step: 0.5, inputMode: 'decimal', className: 'tnum', placeholder: 'Platform default', hint: 'On delivered orders’ medicine value. Only KDC+ sets this; the pharmacy sees it read-only.' })}
            </div>
          </section>
          <section aria-labelledby="onboard-owner">
            <h3 id="onboard-owner" className="mb-2 flex items-center gap-2 text-body-sm font-semibold text-ink-800"><UserRound className="size-4 text-ink-400" />Owner’s login</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {field('ownerName', 'Owner’s full name', { required: true, maxLength: 120, span: true })}
              {field('ownerEmail', 'Owner’s email (user ID)', { required: true, type: 'email', inputMode: 'email', maxLength: 191, placeholder: 'owner@example.in', hint: 'They sign in to the Partner portal with this.' })}
              {field('ownerMobile', 'Owner’s mobile', { type: 'tel', placeholder: '98765 43210', className: 'tnum', hint: 'Optional: the sign-in details also go by SMS when set up.' })}
              <div className="sm:col-span-2">
                <Label htmlFor="onboard-password">Temporary password</Label>
                <div className="flex gap-2">
                  <Input id="onboard-password" type="text" value={v.password} onChange={(e) => set('password', e.target.value)} placeholder="Leave blank to generate one" aria-invalid={Boolean(errors.password)} autoComplete="new-password" spellCheck={false} className="font-mono" disabled={busy} />
                  <Button type="button" variant="secondary" onClick={() => set('password', generatePassword())} disabled={busy}>
                    <Sparkles />
                    Generate
                  </Button>
                </div>
                {errors.password ? <p className="mt-1 text-caption text-critical-700">{errors.password}</p> : <p className="mt-1 text-caption text-ink-400">Shown to you once after creating. They must choose their own password when they first sign in.</p>}
              </div>
            </div>
          </section>
          <ol className="grid gap-2 rounded-tile bg-ink-50/70 px-4 py-3 text-caption text-ink-600 sm:grid-cols-3">
            <li><span className="font-semibold text-ink-800">1. You</span> create the login and share it.</li>
            <li><span className="font-semibold text-ink-800">2. The pharmacy</span> fills in its details and documents, then submits.</li>
            <li><span className="font-semibold text-ink-800">3. You</span> verify the documents and approve: the store goes live.</li>
          </ol>
          {general ? <p role="alert" className="rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{general}</p> : null}
        </DialogBody>
        <DialogFooter className="flex-wrap">
          {managesPharmacies() ? <Link href="/pharmacy/partners/new" className="mr-auto inline-flex items-center gap-1 text-caption text-ink-500 hover:text-ink-800" onClick={(e) => { if (dirty && !window.confirm('Discard this pharmacy and open the full form?')) e.preventDefault() }}>
            Enter every detail yourself instead<ArrowRight className="size-3.5" />
          </Link> : null}
          <Button type="button" variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create pharmacy & login'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
