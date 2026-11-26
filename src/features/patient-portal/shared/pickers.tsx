'use client'
/**
 * Pickers every booking flow in the patient portal shares: who it's for (the
 * account holder or a family member) and where (a saved address). Same data as
 * the patient app (GET /patient/members, GET /patient/addresses).
 */
import Link from 'next/link'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSessionStore } from '@/store/session.store'
import { AddressDialog } from '@/features/patient-portal/account/forms'
import { Check, Home, MapPin, UserRound } from 'lucide-react'
import { api } from '@/lib/api/http'
import { errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { listMembers, type MemberView } from '@/services/portal/patient'

export interface AddressView {
  id: number
  label: string
  line: string
  area: string | null
  city: string | null
  pincode: string
  phone: string | null
  lat: number | null
  lng: number | null
  isDefault: boolean
}
export const listAddresses = () => api.get<AddressView[]>('/patient/addresses')
export const addressText = (a: Pick<AddressView, 'line' | 'area' | 'city' | 'pincode'>) => [a.line, a.area, a.city, a.pincode].filter(Boolean).join(', ')
const relationText = (m: MemberView) => (m.isSelf ? 'You' : m.relation.charAt(0).toUpperCase() + m.relation.slice(1))

function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    load()
      .then((d) => live && setData(d))
      .catch((e) => live && setError(errorText(e)))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return { data, error }
}

const card = (on: boolean) =>
  cn('flex w-full items-start gap-3 rounded-ctl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-brand-600', on ? 'border-brand-600 bg-brand-50/60' : 'border-ink-100 bg-white hover:border-ink-200')

/**
 * Who the booking is for. `multiple`: several people at once (lab tests); otherwise one (consultations).
 * Calls onChange with the chosen member ids; starts on the account holder.
 */
export function MemberPicker({ value, onChange, multiple = false }: { value: number[]; onChange: (ids: number[]) => void; multiple?: boolean }) {
  const { data, error } = useLoad(listMembers)
  useEffect(() => {
    const self = data?.find((m) => m.isSelf)
    if (self && value.length === 0) onChange([self.id])
  }, [data, value.length, onChange])
  if (error) return <p className="text-body-sm text-critical-700">{error}</p>
  if (!data) return <div className="h-16 animate-pulse rounded-ctl bg-ink-50" aria-busy />
  const toggle = (id: number) => onChange(multiple ? (value.includes(id) ? value.filter((v) => v !== id) : [...value, id]) : [id])
  return (
    <div role={multiple ? 'group' : 'radiogroup'} aria-label="Who is this for" className="grid gap-2 sm:grid-cols-2">
      {data.map((m) => {
        const on = value.includes(m.id)
        return (
          <button key={m.id} type="button" role={multiple ? 'checkbox' : 'radio'} aria-checked={on} onClick={() => toggle(m.id)} className={card(on)}>
            <UserRound className="mt-0.5 size-4 shrink-0 text-ink-400" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body-sm font-semibold text-ink-900">{m.name}</span>
              <span className="block text-caption text-ink-500">
                {relationText(m)}
                {m.age !== null ? ` · ${m.age} yrs` : ''}
                {m.gender ? ` · ${m.gender.charAt(0).toUpperCase()}${m.gender.slice(1)}` : ''}
              </span>
            </span>
            {on ? <Check className="size-4 shrink-0 text-brand-700" /> : null}
          </button>
        )
      })}
      <Link href="/my/profile?add=member" className="flex items-center justify-center rounded-ctl border border-dashed border-ink-200 p-3 text-body-sm font-medium text-brand-700 hover:bg-brand-50/40">
        + Add a family member
      </Link>
    </div>
  )
}

/**
 * Where: one of the patient's saved addresses (the default chosen first). Calls onChange with the address.
 * A new address is added right here (POST /patient/addresses) and chosen, without leaving the flow.
 *
 * Optional, for flows that check each address (pharmacy delivery pincodes): `onAddresses` gets the
 * list as it loads or grows, `note` renders a line under an address (`blocked` dims it and shows the
 * note as a warning), and changing `addSignal` to a new non-zero value opens "Add an address".
 */
export function AddressPicker({
  value,
  onChange,
  onAddresses,
  note,
  addSignal = 0,
}: {
  value: number | null
  onChange: (a: AddressView) => void
  onAddresses?: (list: AddressView[]) => void
  note?: (a: AddressView) => { text: ReactNode; blocked?: boolean } | null
  addSignal?: number
}) {
  const loaded = useLoad(listAddresses)
  const [added, setAdded] = useState<AddressView[]>([])
  const [adding, setAdding] = useState(false)
  const [signalSeen, setSignalSeen] = useState(addSignal)
  if (addSignal !== signalSeen) {
    setSignalSeen(addSignal)
    if (addSignal) setAdding(true)
  }
  const phone = useSessionStore((s) => (s.session?.kind === 'patient' ? s.session.mobile : undefined))
  const saved = loaded.data
  const data = useMemo(() => (saved ? [...saved, ...added.filter((a) => !saved.some((x) => x.id === a.id))] : null), [saved, added])
  const error = loaded.error
  useEffect(() => {
    if (saved?.length && value === null) onChange(saved.find((a) => a.isDefault) ?? saved[0])
  }, [saved, value, onChange])
  useEffect(() => {
    if (data) onAddresses?.(data)
  }, [data, onAddresses])
  if (error) return <p className="text-body-sm text-critical-700">{error}</p>
  if (!data) return <div className="h-16 animate-pulse rounded-ctl bg-ink-50" aria-busy />
  return (
    <div role="radiogroup" aria-label="Address" className="grid gap-2">
      {data.length === 0 ? <p className="text-body-sm text-ink-500">No saved addresses yet.</p> : null}
      {data.map((a) => {
        const on = value === a.id
        const flag = note?.(a) ?? null
        return (
          <button key={a.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(a)} className={cn(card(on), flag?.blocked && !on && 'bg-ink-50/40')}>
            {a.label === 'home' ? <Home className="mt-0.5 size-4 shrink-0 text-ink-400" /> : <MapPin className="mt-0.5 size-4 shrink-0 text-ink-400" />}
            <span className="min-w-0 flex-1">
              <span className="block text-body-sm font-semibold text-ink-900 capitalize">
                {a.label}
                {a.isDefault ? <span className="ml-2 text-caption font-medium text-ink-400 normal-case">Default</span> : null}
              </span>
              <span className={cn('block text-caption', flag?.blocked && !on ? 'text-ink-400' : 'text-ink-500')}>{addressText(a)}</span>
              {flag ? <span className={cn('mt-1 block text-caption font-medium', flag.blocked ? 'text-critical-700' : 'text-vital-700')}>{flag.text}</span> : null}
            </span>
            {on ? <Check className="size-4 shrink-0 text-brand-700" /> : null}
          </button>
        )
      })}
      <button type="button" onClick={() => setAdding(true)} className="flex items-center justify-center rounded-ctl border border-dashed border-ink-200 p-3 text-body-sm font-medium text-brand-700 hover:bg-brand-50/40 focus-visible:outline-2 focus-visible:outline-brand-600">
        + Add an address
      </button>
      <AddressDialog
        open={adding}
        address={null}
        defaultPhone={phone}
        onClose={() => setAdding(false)}
        onSaved={(a) => {
          setAdded((list) => [...list.filter((x) => x.id !== a.id), a])
          setAdding(false)
          onChange(a)
        }}
      />
    </div>
  )
}
