'use client'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { errorText } from '@/lib/api/errors'
import { rupee } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { CatalogueItem } from '@/services/portal/inventory'
import { useStoreScope } from './store-scope'

/**
 * Finds a catalogue medicine (GET {store}/catalogue?q=) for a receipt or purchase-order line.
 * The list is portalled with fixed positioning so a scrolling line grid doesn't clip it.
 */
export function MedicinePicker({ value, onPick, onClear, label, invalid, describedBy, disabled }: {
  value: { code: string; name: string; pack: string } | null
  onPick: (m: CatalogueItem) => void
  onClear: () => void
  label: string
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
}) {
  const { inv, kind } = useStoreScope()
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<{ q: string; rows: CatalogueItem[]; error: string | null } | null>(null)
  const [active, setActive] = useState(0)
  const [rect, setRect] = useState<{ left: number; top: number; width: number } | null>(null)
  const term = q.trim()

  useEffect(() => {
    if (term.length < 2) return
    let alive = true
    const t = setTimeout(() => {
      inv.searchCatalogue(term).then(
        (rows) => alive && setResults({ q: term, rows: rows.slice(0, 20), error: null }),
        (e) => alive && setResults({ q: term, rows: [], error: errorText(e) }),
      )
    }, 220)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [inv, term])

  const place = () => {
    const r = inputRef.current?.getBoundingClientRect()
    if (r) setRect({ left: r.left, top: r.bottom + 4, width: Math.max(r.width, 300) })
  }

  // Follows the input while the page or the grid scrolls.
  useEffect(() => {
    if (!open) return
    const follow = (e: Event) => {
      if (e.target instanceof Node && document.getElementById(listId)?.contains(e.target)) return
      const r = inputRef.current?.getBoundingClientRect()
      if (r) setRect({ left: r.left, top: r.bottom + 4, width: Math.max(r.width, 300) })
    }
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', follow)
    return () => {
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', follow)
    }
  }, [open, listId])

  if (value) {
    return (
      <div className="flex min-w-[200px] items-start justify-between gap-1">
        <div className="min-w-0">
          <div className="truncate text-body-sm font-medium text-ink-800" title={value.name}>{value.name || value.code}</div>
          <div className="tnum truncate text-micro text-ink-400">{[value.pack, value.code].filter(Boolean).join(' · ')}</div>
        </div>
        {!disabled ? (
          <button type="button" onClick={() => { onClear(); setQ(''); setTimeout(() => inputRef.current?.focus(), 0) }} className="grid size-6 shrink-0 place-items-center rounded-chip text-ink-400 hover:bg-ink-50 hover:text-ink-700" aria-label={`Change medicine (${label})`}>
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
    )
  }

  const current = results && results.q === term ? results : null
  const rows = term.length >= 2 ? (current?.rows ?? []) : []
  const pick = (m: CatalogueItem) => {
    onPick(m)
    setOpen(false)
    setQ('')
  }

  return (
    <div className="relative min-w-[200px]">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-300" aria-hidden />
      <Input
        ref={inputRef}
        role="combobox"
        aria-label={label}
        aria-expanded={open && term.length >= 2}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && rows[active] ? `${listId}-${active}` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        value={q}
        placeholder="Search medicine…"
        className="h-8 pl-8 text-body-sm"
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
          setActive(0)
          place()
        }}
        onFocus={() => {
          setOpen(true)
          place()
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
            setActive((a) => Math.min(a + 1, Math.max(rows.length - 1, 0)))
            place()
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter' && open && rows[active]) {
            e.preventDefault()
            pick(rows[active])
          } else if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open && term.length >= 2 && rect && typeof document !== 'undefined'
        ? createPortal(
            <ul id={listId} role="listbox" aria-label="Matching medicines" style={{ left: rect.left, top: rect.top, width: rect.width }} className="scrollbar-thin fixed z-[80] max-h-72 overflow-y-auto rounded-chip bg-white p-1 shadow-lift ring-1 ring-ink-100">
              {!current ? <li className="px-3 py-2 text-caption text-ink-400">Searching…</li> : null}
              {current?.error ? <li className="px-3 py-2 text-caption text-critical-700">{current.error}</li> : null}
              {current && !current.error && !rows.length ? <li className="px-3 py-2 text-caption text-ink-400">No active medicine matches “{term}”.{kind === 'portal' ? <> Not in the KDC+ catalogue? <a href="/pharmacy-portal/medicine-requests" className="font-medium text-brand-700 hover:underline">Request it</a>.</> : null}</li> : null}
              {rows.map((m, i) => (
                <li
                  key={m.code}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(m)}
                  className={cn('cursor-pointer rounded-lg px-3 py-1.5', i === active ? 'bg-brand-50 text-brand-800' : 'text-ink-700')}
                >
                  <div className="truncate text-body-sm font-medium">{m.name}</div>
                  <div className="tnum truncate text-micro text-ink-400">{[m.strength, m.pack, m.manufacturer, m.code, `MRP ${rupee(m.mrp)}`, m.gstRate !== null ? `GST ${m.gstRate}%` : null].filter(Boolean).join(' · ')}</div>
                </li>
              ))}
            </ul>,
            document.body,
          )
        : null}
    </div>
  )
}
