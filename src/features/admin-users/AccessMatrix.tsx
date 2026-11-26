'use client'
import { Fragment } from 'react'
import { ShieldAlert } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { ACCESS_ACTIONS, ACCESS_GROUPS, PRIVILEGED, slugsOf, withImplied } from '@/lib/access'
import { cn } from '@/lib/utils'
import type { PermissionModuleDef } from '@/types'

type Tri = boolean | 'indeterminate'
const tri = (on: number, of: number): Tri => (of === 0 ? false : on === of ? true : on === 0 ? false : 'indeterminate')

interface Props {
  catalog: PermissionModuleDef[]
  value: Set<string>
  onChange?: (next: Set<string>) => void
  /** Marks cells that differ from it (what's saved), so the pending change is visible before saving. */
  baseline?: Set<string>
  readOnly?: boolean
  /** Group order (modules keep catalog order inside one). Default: the admin panel's areas. */
  groups?: string[]
  /** Slugs flagged with a shield (default: the admin panel's privileged ones), and what the shield says. */
  privileged?: Set<string>
  privilegedLabel?: string
  /** Cells this editor may not change (they keep their state; row, column and select-all skip them). */
  locked?: Set<string>
  lockedHint?: string
}

/**
 * Module rows × View / Edit / Approve checkboxes for one person's access, in the
 * roles matrix's look, grouped by area. Ticking Edit, Approve or an extra action
 * ticks View too (shown as implied); unticking View clears the rest of the row.
 * Row and column checkboxes select or clear everything in them. Takes any catalog
 * in `PermissionModuleDef` shape: the admin panel's, or the Partner portal's.
 */
export function AccessMatrix({ catalog, value, onChange, baseline, readOnly, groups: groupOrder = ACCESS_GROUPS, privileged: privilegedSlugs = PRIVILEGED, privilegedLabel = 'Lets them manage admins, roles or settings approvals', locked, lockedHint = 'You can’t change this' }: Props) {
  const hasExtras = catalog.some((m) => m.extras.length)
  const known = new Set(groupOrder)
  const groups = [...groupOrder, ...new Set(catalog.map((m) => m.group).filter((g) => !known.has(g)))].map((g) => ({ name: g, modules: catalog.filter((m) => m.group === g) })).filter((g) => g.modules.length)
  const disabled = readOnly || !onChange
  const isLocked = (slug: string) => Boolean(locked?.has(slug))

  const everyModule = catalog.map((m) => m.key)
  const toggle = (m: PermissionModuleDef, slug: string) => {
    if (isLocked(slug)) return
    const next = new Set(value)
    const on = !next.has(slug)
    if (on) next.add(slug)
    else next.delete(slug)
    onChange?.(withImplied(next, catalog, !on && slug === m.grid.view ? [m.key] : []))
  }
  /** Ticks or clears `slugs`; `clearedViewOf`: the modules whose View this clears (their other cells go too). */
  const setMany = (all: string[], on: boolean, clearedViewOf: string[] = []) => {
    const slugs = all.filter((s) => !isLocked(s))
    const next = new Set(value)
    slugs.forEach((s) => (on ? next.add(s) : next.delete(s)))
    // A locked cell keeps its module's View (only clear rows the editor fully controls).
    const cleared = clearedViewOf.filter((k) => !catalog.find((m) => m.key === k)?.grid.view || !isLocked(catalog.find((m) => m.key === k)!.grid.view!))
    onChange?.(withImplied(next, catalog, on ? [] : cleared))
  }

  const columnSlugs = (a: (typeof ACCESS_ACTIONS)[number]) => catalog.flatMap((m) => (m.grid[a] ? [m.grid[a]!] : []))
  const extraSlugs = catalog.flatMap((m) => m.extras.map((e) => e.slug))
  const allSlugs = catalog.flatMap(slugsOf)
  const count = (slugs: string[]) => slugs.filter((s) => value.has(s)).length
  const changed = (slug: string) => baseline !== undefined && baseline.has(slug) !== value.has(slug)
  /** View held because something else in the row needs it. */
  const implied = (m: PermissionModuleDef, slug: string) => slug === m.grid.view && value.has(slug) && slugsOf(m).some((s) => s !== slug && value.has(s))

  const cell = (m: PermissionModuleDef, slug: string, label: string) => {
    const why = [m.hints?.[slug] ?? m.extras.find((e) => e.slug === slug)?.hint, implied(m, slug) ? 'Included: the other ticks in this row need it.' : null, isLocked(slug) ? lockedHint : null, changed(slug) ? (value.has(slug) ? 'Will be added.' : 'Will be removed.') : null].filter(Boolean).join(' ')
    return (
      <span className={cn('inline-flex rounded-[8px] p-1', changed(slug) && (value.has(slug) ? 'bg-vital-50 ring-1 ring-vital-200' : 'bg-critical-50 ring-1 ring-critical-200'), implied(m, slug) && !changed(slug) && 'opacity-70')} title={why || undefined}>
        <Checkbox aria-label={`${m.label}: ${label}`} disabled={disabled || isLocked(slug)} checked={value.has(slug)} onCheckedChange={() => toggle(m, slug)} />
      </span>
    )
  }

  return (
    <div className="scrollbar-thin overflow-x-auto">
      <table className="w-full min-w-[520px] text-body-sm">
        <thead>
          <tr className="text-caption text-ink-400">
            <th className="py-1.5 text-left font-medium">
              <span className="inline-flex items-center gap-2">
                {!disabled ? <Checkbox aria-label="Select everything" checked={tri(count(allSlugs), allSlugs.length)} onCheckedChange={(c) => setMany(allSlugs, c === true, everyModule)} /> : null}
                Module
              </span>
            </th>
            {ACCESS_ACTIONS.map((a) => {
              const slugs = columnSlugs(a)
              return (
                <th key={a} className="w-24 py-1.5 text-center font-medium capitalize">
                  <span className="inline-flex flex-col items-center gap-1">
                    {a}
                    {!disabled ? <Checkbox aria-label={`All ${a}`} checked={tri(count(slugs), slugs.length)} onCheckedChange={(c) => setMany(slugs, c === true, a === 'view' ? everyModule : [])} /> : null}
                  </span>
                </th>
              )
            })}
            {hasExtras ? (
              <th className="w-40 py-1.5 text-left font-medium">
                <span className="inline-flex flex-col items-start gap-1">
                  Other
                  {!disabled ? <Checkbox aria-label="All other actions" checked={tri(count(extraSlugs), extraSlugs.length)} onCheckedChange={(c) => setMany(extraSlugs, c === true)} /> : null}
                </span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <Fragment key={g.name}>
              <tr>
                <th colSpan={4 + (hasExtras ? 1 : 0)} scope="colgroup" className="pt-3 pb-1 text-left text-caption font-semibold tracking-wide text-ink-400 uppercase">
                  {g.name}
                </th>
              </tr>
              {g.modules.map((m) => {
                const row = slugsOf(m)
                const privileged = row.some((s) => privilegedSlugs.has(s))
                return (
                  <tr key={m.key} className="border-t border-ink-50">
                    <td className="py-1 text-ink-700">
                      <span className="inline-flex items-center gap-2">
                        {!disabled ? <Checkbox aria-label={`All of ${m.label}`} checked={tri(count(row), row.length)} disabled={row.every(isLocked)} onCheckedChange={(c) => setMany(row, c === true, [m.key])} /> : null}
                        <span className="min-w-0">
                          <span className="inline-flex items-center gap-1.5">
                            {m.label}
                            {privileged ? <ShieldAlert className="size-3.5 text-caution-600" aria-label={privilegedLabel} /> : null}
                          </span>
                          {m.hint ? <span className="block text-micro text-ink-400">{m.hint}</span> : null}
                        </span>
                      </span>
                    </td>
                    {ACCESS_ACTIONS.map((a) => (
                      <td key={a} className="py-1 text-center">{m.grid[a] ? cell(m, m.grid[a]!, a) : <span className="text-ink-200">—</span>}</td>
                    ))}
                    {hasExtras ? (
                      <td className="py-1">
                        {m.extras.map((e) => (
                          <label key={e.slug} className="mr-2 inline-flex items-center gap-1.5 text-caption text-ink-600">
                            {cell(m, e.slug, e.label)}
                            {e.label}
                          </label>
                        ))}
                      </td>
                    ) : null}
                  </tr>
                )
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}
