'use client'
import { useEffect, useId, useState } from 'react'
import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import type { Supplier } from '@/services/portal/store'
import { useStoreScope } from '../pharmacy-portal/store-scope'

export type SupplierRef = { code: string; name: string; gstin?: string | null }

/** Finds an active supplier by name, code, GSTIN or phone (a combobox). */
export function SupplierPicker({ id, value, onPick, onClear, invalid, describedBy, disabled }: { id: string; value: SupplierRef | null; onPick: (s: Supplier) => void; onClear: () => void; invalid?: boolean; describedBy?: string; disabled?: boolean }) {
  const listId = useId()
  const { purchasing } = useStoreScope()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [results, setResults] = useState<{ q: string; rows: Supplier[]; error: string | null } | null>(null)
  const term = q.trim()

  useEffect(() => {
    if (!open) return
    let alive = true
    const t = setTimeout(() => {
      purchasing.searchSuppliers(term).then(
        (rows) => alive && setResults({ q: term, rows, error: null }),
        (e) => alive && setResults({ q: term, rows: [], error: errorText(e) }),
      )
    }, 200)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [term, open, purchasing])

  if (value) {
    return (
      <div className="flex h-9 items-center justify-between gap-2 rounded-chip bg-ink-50/60 px-3 ring-1 ring-inset ring-ink-100">
        <span className="min-w-0 truncate text-body-sm text-ink-800">
          <span className="font-medium">{value.name}</span> <span className="tnum text-caption text-ink-400">{value.code}</span>
        </span>
        {!disabled ? (
          <button type="button" onClick={onClear} className="grid size-6 shrink-0 place-items-center rounded-chip text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label="Change supplier">
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
    )
  }

  const current = results && results.q === term ? results : null
  const rows = current?.rows ?? []
  const pick = (s: Supplier) => {
    onPick(s)
    setOpen(false)
    setQ('')
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-300" aria-hidden />
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && rows[active] ? `${listId}-${active}` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        value={q}
        placeholder="Search supplier…"
        className="pl-8"
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
            setActive((a) => Math.min(a + 1, Math.max(rows.length - 1, 0)))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter' && open && rows[active]) {
            e.preventDefault()
            pick(rows[active])
          } else if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open ? (
        <ul id={listId} role="listbox" aria-label="Suppliers" className="scrollbar-thin absolute z-[60] mt-1 max-h-72 w-full min-w-[260px] overflow-y-auto rounded-chip bg-white p-1 shadow-lift ring-1 ring-ink-100">
          {!current ? <li className="px-3 py-2 text-caption text-ink-400">Searching…</li> : null}
          {current?.error ? <li className="px-3 py-2 text-caption text-critical-700">{current.error}</li> : null}
          {current && !current.error && !rows.length ? <li className="px-3 py-2 text-caption text-ink-400">{term ? `No active supplier matches “${term}”.` : 'No active suppliers yet: add one under Suppliers.'}</li> : null}
          {rows.map((s, i) => (
            <li key={s.code} id={`${listId}-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => pick(s)} className={cn('cursor-pointer rounded-lg px-3 py-1.5', i === active ? 'bg-brand-50 text-brand-800' : 'text-ink-700')}>
              <div className="truncate text-body-sm font-medium">{s.name}</div>
              <div className="tnum truncate text-micro text-ink-400">{[s.code, s.city, s.gstin, s.phone].filter(Boolean).join(' · ')}</div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
