'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Check, CornerDownLeft, Loader2, MapPin, Search } from 'lucide-react'
import { Input, Label } from '@/components/ui/input'
import { ApiError } from '@/lib/api/errors'
import { INDIAN_STATES } from '@/lib/india'
import { cn } from '@/lib/utils'
import { addressAutofillEnabled, getPlace, lookupPincode, suggestAddresses, type AddressSuggestion, type FoundAddress } from '@/services/geo.service'

export const newSession = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)

const rowKey = (sg: AddressSuggestion) => sg.placeId ?? `${sg.main}-${sg.pincode}`

/**
 * Google Maps type-ahead for `term` near `city` (2+ characters, not just digits). Results are keyed by
 * the search, so nothing is set synchronously in an effect. `off`: Google isn't set up or is unavailable.
 * One session id per search; a pick ends it (clear `sessionRef.current`): Google bills the typing and the pick as one session.
 */
export function useAddressSuggestions(term: string, city = '') {
  const session = useRef('')
  const [found, setFound] = useState<{ key: string; rows: AddressSuggestion[]; note: string | null; off?: boolean } | null>(null)
  const key = term.length >= 2 && !/^\d+$/.test(term) ? `${city}|${term}` : null
  useEffect(() => {
    if (!key) return
    let alive = true
    session.current ||= newSession()
    suggestAddresses(term, city, session.current).then(
      (rows) => alive && setFound({ key, rows, note: null }),
      (e: unknown) => {
        if (!alive) return
        // 429: say so. Not set up, unavailable or not deployed: no Google rows.
        const busy = e instanceof ApiError && e.status === 429
        setFound({ key, rows: [], note: busy ? e.message : null, off: !busy })
      },
    )
    return () => {
      alive = false
    }
  }, [key, city, term])
  const current = key && found?.key === key ? found : null
  return { key, current, loading: Boolean(key) && !current, suggestions: current?.rows ?? [], sessionRef: session }
}

/** The dropdown under a type-ahead box: suggestions (typed text in bold), a 429 note or an empty message, and the Google Maps attribution. */
export function SuggestionMenu({
  listId,
  loading,
  suggestions,
  note,
  term,
  active,
  setActive,
  onPick,
  picking,
  pickError,
  isOn,
  verb,
  empty,
}: {
  listId: string
  loading: boolean
  suggestions: AddressSuggestion[]
  note: string | null | undefined
  term: string
  active: number
  setActive: (i: number) => void
  onPick: (sg: AddressSuggestion) => void
  /** rowKey of the suggestion being looked up. */
  picking: string | null
  pickError: string | null
  /** Already chosen: shown as done, not pickable. */
  isOn?: (sg: AddressSuggestion) => boolean
  /** What Enter does, e.g. "Add". */
  verb: string
  empty: string
}) {
  return (
    <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-tile bg-white shadow-card ring-1 ring-ink-100">
      <ul id={listId} role="listbox" aria-label="Address suggestions" className="max-h-[320px] overflow-y-auto py-1">
        {loading && !suggestions.length ? (
          [0, 1, 2].map((i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2.5" aria-hidden>
              <span className="size-8 shrink-0 animate-pulse rounded-full bg-ink-50" />
              <span className="flex-1 space-y-1.5">
                <span className="block h-3 w-1/3 animate-pulse rounded bg-ink-50" />
                <span className="block h-2.5 w-2/3 animate-pulse rounded bg-ink-50" />
              </span>
            </li>
          ))
        ) : suggestions.length ? (
          suggestions.map((sg, i) => {
            const on = Boolean(isOn?.(sg))
            return (
              <li
                key={rowKey(sg)}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()} // keep focus in the box
                onMouseEnter={() => setActive(i)}
                onClick={() => !on && onPick(sg)}
                className={cn('flex cursor-pointer items-center gap-3 px-3 py-2.5', i === active && 'bg-brand-50', on && 'cursor-default opacity-60')}
              >
                <span className={cn('grid size-8 shrink-0 place-items-center rounded-full', i === active ? 'bg-white text-brand-600 ring-1 ring-brand-100' : 'bg-ink-50 text-ink-500')}>
                  {picking === rowKey(sg) ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <MapPin className="size-4" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-sm text-ink-900">
                    <Highlight text={sg.main} query={term} />
                  </span>
                  <span className="block truncate text-caption text-ink-500">{sg.secondary}</span>
                </span>
                {on ? (
                  <span className="inline-flex items-center gap-1 text-caption font-semibold text-vital-700"><Check className="size-3.5" aria-hidden />Added</span>
                ) : sg.pincode ? (
                  <span className="tnum rounded-chip bg-ink-50 px-2 py-0.5 text-caption font-semibold text-ink-700">{sg.pincode}</span>
                ) : i === active ? (
                  <span className="inline-flex items-center gap-1 text-caption text-brand-700">{verb}<CornerDownLeft className="size-3.5" aria-hidden /></span>
                ) : null}
              </li>
            )
          })
        ) : note ? (
          <li className="px-3 py-3 text-body-sm text-ink-500">{note}</li>
        ) : (
          <li className="px-3 py-3 text-body-sm text-ink-500">{empty}</li>
        )}
      </ul>
      {pickError ? <p role="alert" className="border-t border-ink-50 px-3 py-2 text-caption text-critical-700">{pickError}</p> : null}
      <p className="flex items-center justify-between border-t border-ink-50 bg-ink-50/40 px-3 py-1.5 text-[11px] text-ink-400">
        <span>↑↓ to move · Enter to {verb.toLowerCase()} · Esc to close</span>
        <span className="font-medium">Google Maps</span>
      </p>
    </div>
  )
}

/** The typed text in bold where it appears in a suggestion. */
function Highlight({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1
  if (at < 0) return <span className="font-semibold">{text}</span>
  return (
    <>
      {text.slice(0, at)}
      <span className="font-bold text-brand-700">{text.slice(at, at + query.length)}</span>
      {text.slice(at + query.length)}
    </>
  )
}

type AddressField = 'addressLine' | 'locality' | 'city' | 'pincode' | 'state'

/**
 * The address fields a found address fills: the street line only into an empty box, the city only when
 * it is one of the form's choices, the state only when it is a known state. `onlyEmpty`: leave every typed field alone.
 */
export function addressFill(a: FoundAddress, current: Record<AddressField, string>, cities: readonly string[], onlyEmpty = false): Partial<Record<AddressField, string>> {
  const next: Record<AddressField, string> = {
    addressLine: a.line?.trim() ?? '',
    locality: a.area?.trim() ?? '',
    city: cities.includes(a.city) ? a.city : '',
    pincode: a.pincode ?? '',
    state: (INDIAN_STATES as readonly string[]).includes(a.state) ? a.state : '',
  }
  return Object.fromEntries(Object.entries(next).filter(([k, v]) => v && !((onlyEmpty || k === 'addressLine') && current[k as AddressField].trim()))) as Partial<Record<AddressField, string>>
}

/**
 * "Find the address on Google Maps": a type-ahead whose pick hands back the full address with its map pin.
 * Renders nothing when Google Maps isn't set up (GET /config/public addressAutofill, or a 503): the form's own fields still work.
 */
export function AddressSearch({
  id = 'address-search',
  city = '',
  label = 'Find the address on Google Maps',
  placeholder,
  hint = 'Pick a result to fill in the address and map pin, then check them below.',
  onPick,
  disabled,
  className,
}: {
  id?: string
  /** Search near this city (any city when empty). */
  city?: string
  label?: string
  placeholder?: string
  hint?: string
  onPick: (address: FoundAddress) => void
  disabled?: boolean
  className?: string
}) {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  useEffect(() => {
    let alive = true
    void addressAutofillEnabled().then((ok) => alive && setEnabled(ok))
    return () => {
      alive = false
    }
  }, [])

  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250)
    return () => clearTimeout(t)
  }, [q])

  const { key, current, loading, suggestions, sessionRef } = useAddressSuggestions(term, city)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [picking, setPicking] = useState<string | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const [filled, setFilled] = useState<string | null>(null)
  const listId = useId()
  const showMenu = open && Boolean(key) && !current?.off

  const pick = async (sg: AddressSuggestion) => {
    setPickError(null)
    setPicking(rowKey(sg))
    try {
      // Geocoding-fallback suggestions (no placeId) only carry the PIN code: the rest comes from it.
      const a = sg.placeId ? await getPlace(sg.placeId, sessionRef.current || newSession()) : sg.pincode ? await lookupPincode(sg.pincode) : null
      if (!a) return setPickError('Google has no details for this place. Pick another, or fill in the fields.')
      onPick(a)
      setFilled(a.formatted || sg.main)
      setQ('')
      setOpen(false)
      sessionRef.current = ''
    } catch (e) {
      setPickError(e instanceof Error ? e.message : 'Couldn’t look up that place.')
    } finally {
      setPicking(null)
    }
  }

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') return setOpen(false)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!suggestions.length) return
      e.preventDefault()
      setOpen(true)
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : suggestions.length - 1)) % suggestions.length)
    }
    if (e.key === 'Enter') {
      e.preventDefault() // never submit the form from the search box
      if (showMenu && suggestions[active]) void pick(suggestions[active])
    }
  }

  if (!enabled || current?.off) return null
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
        <Input
          id={id}
          value={q}
          onChange={(e) => (setQ(e.target.value), setOpen(true), setActive(0), setPickError(null))}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKey}
          placeholder={placeholder ?? `Search a shop, building, street or area${city ? ` in ${city}` : ''}`}
          className="pl-9 pr-9"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showMenu}
          aria-controls={listId}
          aria-activedescendant={showMenu && suggestions[active] ? `${listId}-${active}` : undefined}
          aria-describedby={`${id}-hint`}
          autoComplete="off"
          disabled={disabled}
        />
        {loading || picking ? <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-brand-500" aria-hidden /> : null}
        {showMenu ? (
          <SuggestionMenu
            listId={listId}
            loading={loading}
            suggestions={suggestions}
            note={current?.note}
            term={term}
            active={active}
            setActive={setActive}
            onPick={(sg) => void pick(sg)}
            picking={picking}
            pickError={pickError}
            verb="Use"
            empty={`No address matches “${term}”. Check the spelling, or fill in the fields below.`}
          />
        ) : null}
      </div>
      <p id={`${id}-hint`} className="mt-1 text-caption text-ink-400" aria-live="polite">
        {filled ? <>Filled from Google Maps: <span className="text-ink-600">{filled}</span>. Check the fields below.</> : hint}
      </p>
    </div>
  )
}
