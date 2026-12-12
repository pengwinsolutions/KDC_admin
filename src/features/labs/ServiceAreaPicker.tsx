'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Loader2, MapPin, Plus, Search, Sparkles, X } from 'lucide-react'
import { StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { newSession, SuggestionMenu, useAddressSuggestions } from '@/components/forms/AddressSearch'
import { listServiceAreas, type ServiceArea } from '@/services/agents.service'
import { getPlace, type AddressSuggestion } from '@/services/geo.service'

const PIN = /^[1-9]\d{5}$/

/**
 * Where a field agent works: the PIN codes they cover, picked by area name or PIN code from what
 * KDC+ knows about the city (patients' addresses, labs' areas, recent bookings), with each area's
 * demand and how many agents already cover it. Automatic dispatch prefers an agent covering the
 * booking's exact PIN code; none listed means the whole city.
 */
export function ServiceAreaPicker({
  id = 'service-areas',
  city,
  value,
  onChange,
  homePincode,
  disabled,
  error,
}: {
  /** The search box's id (the label points at it; a form focuses it on an error). */
  id?: string
  city: string
  value: string[]
  onChange: (pins: string[]) => void
  homePincode?: string
  disabled?: boolean
  error?: string
}) {
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<ServiceArea[] | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  // Names for chips, remembered from every list seen (selected PINs may not be in the current search).
  const [known, setKnown] = useState<Record<string, ServiceArea>>({})
  // Names of places picked from Google: the chip says "500084 · Kondapur", not whatever an old address called it.
  const [picked, setPicked] = useState<Record<string, string>>({})

  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250)
    return () => clearTimeout(t)
  }, [q])

  useEffect(() => {
    if (!city) return
    let alive = true
    listServiceAreas(city, term).then(
      (rows) => {
        if (!alive) return
        setFailed(null)
        setResults(rows)
        setKnown((k) => ({ ...k, ...Object.fromEntries(rows.map((r) => [r.pincode, r])) }))
      },
      (e: Error) => alive && setFailed(e.message),
    )
    return () => {
      alive = false
    }
  }, [city, term])

  // Google Maps type-ahead: any area or address, not only the PIN codes KDC+ has seen.
  const { key: suggestKey, current, loading, suggestions, sessionRef } = useAddressSuggestions(city ? term : '', city)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [picking, setPicking] = useState<string | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const showMenu = open && Boolean(suggestKey) && !current?.off

  const pick = async (sg: AddressSuggestion) => {
    setPickError(null)
    let pin = sg.pincode
    let area = sg.main
    if (!pin && sg.placeId) {
      setPicking(sg.placeId)
      try {
        const place = await getPlace(sg.placeId, sessionRef.current || newSession())
        pin = place.pincode
        area = place.area || sg.main
      } catch (e) {
        setPickError(e instanceof Error ? e.message : 'Couldn’t look up that place.')
        return
      } finally {
        setPicking(null)
      }
    }
    if (!pin) return setPickError('Google has no PIN code for this place. Type the PIN code instead.')
    const code = pin
    setPicked((m) => ({ ...m, [code]: area }))
    add(code)
    setQ('')
    setOpen(false)
    sessionRef.current = ''
    inputRef.current?.focus()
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
      e.preventDefault() // never submit the agent form from the search box
      const pinTyped = q.trim()
      if (PIN.test(pinTyped)) {
        add(pinTyped)
        setQ('')
      } else if (showMenu && suggestions[active]) void pick(suggestions[active])
    }
  }

  const chosen = useMemo(() => new Set(value), [value])
  const add = (pin: string) => !chosen.has(pin) && onChange([...value, pin])
  const remove = (pin: string) => onChange(value.filter((p) => p !== pin))
  const label = (pin: string) => picked[pin] ?? known[pin]?.areas[0]
  const typedPin = PIN.test(q.trim()) && !chosen.has(q.trim()) && !results?.some((r) => r.pincode === q.trim()) ? q.trim() : null
  // Busy areas nobody covers yet: one click to take them on.
  const gaps = !term && results ? results.filter((r) => r.bookings30d > 0 && r.agentsCovering === 0 && !chosen.has(r.pincode)) : []
  const home = homePincode && PIN.test(homePincode) && !chosen.has(homePincode) ? homePincode : null

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Label htmlFor={id}>Service areas</Label>
        <span className="text-caption text-ink-400">
          {value.length ? `${value.length} PIN code${value.length === 1 ? '' : 's'} · jobs here come to this agent first` : `Whole of ${city || 'their city'}`}
        </span>
      </div>

      {/* Chosen areas */}
      {value.length ? (
        <div className="flex flex-wrap gap-2">
          {value.map((pin) => (
            <span key={pin} className="inline-flex items-center gap-1.5 rounded-chip bg-brand-50 py-1 pl-2.5 pr-1 text-body-sm text-brand-800 ring-1 ring-inset ring-brand-200">
              <MapPin className="size-3.5 text-brand-600" aria-hidden />
              <span className="tnum font-semibold">{pin}</span>
              {label(pin) ? <span className="text-brand-700">· {label(pin)}</span> : null}
              {!disabled && (
                <button type="button" onClick={() => remove(pin)} aria-label={`Remove ${pin}`} className="ml-0.5 rounded-full p-1 text-brand-500 hover:bg-brand-100 hover:text-brand-800">
                  <X className="size-3.5" />
                </button>
              )}
            </span>
          ))}
          {!disabled && value.length > 1 && (
            <button type="button" onClick={() => onChange([])} className="text-caption font-medium text-ink-500 underline-offset-2 hover:underline">
              Clear all
            </button>
          )}
        </div>
      ) : (
        <p className="rounded-tile bg-ink-50 px-3 py-2.5 text-body-sm text-ink-600">
          No areas set: this agent can be given home collections anywhere in {city || 'their city'}. Add areas so jobs there come to them first.
        </p>
      )}
      {error ? <p id={`${id}-err`} className="text-caption text-critical-700">{error}</p> : null}

      {!disabled && (
        <>
          {(home || gaps.length > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {home && (
                <Button type="button" variant="secondary" size="sm" onClick={() => add(home)}>
                  <Plus /> Home area {home}
                  {label(home) ? ` · ${label(home)}` : ''}
                </Button>
              )}
              {gaps.length > 0 && (
                <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...value, ...gaps.map((g) => g.pincode)])}>
                  <Sparkles /> Add {gaps.length} busy area{gaps.length === 1 ? '' : 's'} nobody covers
                </Button>
              )}
            </div>
          )}

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
            <Input
              ref={inputRef}
              id={id}
              value={q}
              onChange={(e) => (setQ(e.target.value), setOpen(true), setActive(0), setPickError(null))}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={onKey}
              placeholder={`Search an area, street or PIN code in ${city || 'the city'}`}
              className="pl-9 pr-9"
              role="combobox"
              aria-label="Search service areas"
              aria-autocomplete="list"
              aria-expanded={showMenu}
              aria-controls={listId}
              aria-activedescendant={showMenu && suggestions[active] ? `${listId}-${active}` : undefined}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-err` : undefined}
              autoComplete="off"
              disabled={!city}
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
                isOn={(sg) => Boolean(sg.pincode && chosen.has(sg.pincode))}
                verb="Add"
                empty={`No address matches “${term}”. Check the spelling, or type a 6-digit PIN code.`}
              />
            ) : null}
          </div>

          <div className="max-h-[280px] overflow-y-auto rounded-tile ring-1 ring-inset ring-ink-100">
            {!city ? (
              <p className="px-3 py-3 text-body-sm text-ink-500">Choose the agent’s city first.</p>
            ) : failed ? (
              <p className="px-3 py-3 text-body-sm text-critical-700">{failed}</p>
            ) : results === null ? (
              <p className="px-3 py-3 text-body-sm text-ink-500">Loading areas…</p>
            ) : (
              <ul className="divide-y divide-ink-100">
                {typedPin && (
                  <li className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-body-sm text-ink-700">
                      PIN code <span className="tnum font-semibold">{typedPin}</span> (no bookings or addresses yet)
                    </span>
                    <Button type="button" size="sm" variant="secondary" onClick={() => (add(typedPin), setQ(''))}>
                      <Plus /> Add
                    </Button>
                  </li>
                )}
                {results.length === 0 && !typedPin ? <li className="px-3 py-3 text-body-sm text-ink-500">No matching areas. Type a 6-digit PIN code to add it directly.</li> : null}
                {results.map((r) => {
                  const on = chosen.has(r.pincode)
                  return (
                    <li key={r.pincode} className={cn('flex items-center justify-between gap-3 px-3 py-2.5', on && 'bg-brand-50/50')}>
                      <div className="min-w-0">
                        <p className="truncate text-body-sm text-ink-900">
                          <span className="tnum font-semibold">{r.pincode}</span>
                          {r.areas.length ? <span className="text-ink-600"> · {r.areas.join(', ')}</span> : null}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          <StatusBadge tone={r.bookings30d ? 'info' : 'neutral'} label={`${r.bookings30d} collection${r.bookings30d === 1 ? '' : 's'} in 30 days`} />
                          <StatusBadge tone={r.agentsCovering ? 'success' : r.bookings30d ? 'pending' : 'neutral'} label={r.agentsCovering ? (r.agentsCovering === 1 ? '1 agent covers it' : `${r.agentsCovering} agents cover it`) : 'No agent covers it'} />
                        </div>
                      </div>
                      <Button type="button" size="sm" variant={on ? 'ghost' : 'secondary'} onClick={() => (on ? remove(r.pincode) : add(r.pincode))} aria-pressed={on}>
                        {on ? 'Added ✓' : (
                          <>
                            <Plus /> Add
                          </>
                        )}
                      </Button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  )
}
