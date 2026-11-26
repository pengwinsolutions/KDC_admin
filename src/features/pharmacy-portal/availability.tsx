'use client'
import Link from 'next/link'
import { useState } from 'react'
import { ChevronDown, PackageX } from 'lucide-react'
import { StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { count, date } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { setAvailability, type UnavailableMedicine } from '@/services/portal/compliance'
import { confirmAction } from '@/store/overlay.store'

/**
 * Wave 3 medicine availability (catalogue.edit): a medicine marked unavailable isn't
 * sold or reserved from this store's stock, and KDC+ won't assign orders needing it
 * here. Orders already reserved aren't affected.
 */
const MAX = 200

/** Bulk (inventory list selection), in chunks the server accepts; asks first when switching off. */
export function setMedicinesAvailable(codes: string[], available: boolean, done: () => void) {
  const run = async () => {
    let updated = 0
    for (let i = 0; i < codes.length; i += MAX) updated += (await setAvailability(codes.slice(i, i + MAX), available)).updated
    return updated
  }
  if (available) return act(run, (n) => `${count(n || codes.length)} medicine${codes.length === 1 ? '' : 's'} available to order`).then(done, () => undefined)
  confirmAction({
    title: `Mark ${count(codes.length)} medicine${codes.length === 1 ? '' : 's'} unavailable?`,
    description: 'KDC+ won’t assign you orders that need them, and their stock here isn’t sold. Orders you already have keep their reserved stock.',
    confirmLabel: 'Mark unavailable',
    destructive: true,
    onConfirm: async () => {
      await act(run, (n) => `${count(n || codes.length)} medicine${codes.length === 1 ? '' : 's'} marked unavailable`)
      done()
    },
  })
}

/** The "Orderable" cell / item-page control: a switch with catalogue.edit, else a badge. */
export function AvailabilitySwitch({ code, name, unavailable, canEdit, onChanged, withLabel }: { code: string; name: string; unavailable: boolean; canEdit: boolean; onChanged: () => void; withLabel?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [optimistic, setOptimistic] = useState<boolean | null>(null)
  const available = optimistic ?? !unavailable
  if (!canEdit) return unavailable ? <StatusBadge label="Unavailable" tone="danger" /> : withLabel ? <StatusBadge label="Available to order" tone="success" /> : <span className="text-caption text-ink-400">Yes</span>
  const change = async (next: boolean) => {
    setBusy(true)
    setOptimistic(next)
    try {
      await act(() => setAvailability([code], next), next ? `${name} is available to order` : `${name} marked unavailable`)
      onChanged()
    } catch {
      // act() toasted it.
    } finally {
      setOptimistic(null)
      setBusy(false)
    }
  }
  return (
    <span className="inline-flex items-center gap-2" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Switch checked={available} onCheckedChange={(v) => void change(v)} disabled={busy} aria-label={`${name}: available to order`} className={cn(!available && 'data-[state=unchecked]:bg-critical-200')} />
      {withLabel ? <span className={cn('text-body-sm font-medium', available ? 'text-ink-700' : 'text-critical-700')}>{available ? 'Available to order' : 'Not available to order'}</span> : !available ? <span className="text-caption font-medium text-critical-700">Off</span> : null}
    </span>
  )
}

/** The medicines this store marked unavailable, above the inventory list (collapsed to a summary). */
export function UnavailableList({ rows, canEdit, onChanged }: { rows: UnavailableMedicine[]; canEdit: boolean; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mb-3 rounded-tile bg-white shadow-tile">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left" aria-expanded={open}>
        <span className="grid size-8 place-items-center rounded-tile bg-critical-50 text-critical-600">
          <PackageX className="size-4" />
        </span>
        <span className="min-w-0 flex-1 text-body-sm">
          <span className="font-semibold text-ink-800">{count(rows.length)} medicine{rows.length === 1 ? '' : 's'} not available to order</span>
          <span className="hidden text-ink-400 sm:inline"> · KDC+ won’t assign orders needing {rows.length === 1 ? 'it' : 'them'} to your store</span>
        </span>
        <ChevronDown className={cn('size-4 text-ink-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <ul className="divide-y divide-ink-50 border-t border-ink-50">
          {rows.map((m) => (
            <li key={m.medicineCode} className="flex items-center gap-3 px-4 py-2">
              <div className="min-w-0 flex-1">
                <Link href={`/pharmacy-portal/inventory/${encodeURIComponent(m.medicineCode)}`} className="truncate text-body-sm font-medium text-brand-700 hover:underline">{m.name}</Link>
                <p className="tnum truncate text-caption text-ink-400">{[m.pack, m.medicineCode, m.since ? `since ${date(m.since)}` : null].filter(Boolean).join(' · ')}</p>
              </div>
              {canEdit ? (
                <Button variant="secondary" size="sm" onClick={() => void setMedicinesAvailable([m.medicineCode], true, onChanged)}>
                  Make available
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
