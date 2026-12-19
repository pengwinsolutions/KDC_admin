'use client'
import * as React from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Columns3, Download, MoreHorizontal, Rows3, Rows4, Search, SlidersHorizontal, X } from 'lucide-react'
import { toast } from 'sonner'
import type { ListParams, Option, Paged, SortDir } from '@/types'
import { useListQuery } from '@/hooks/useListQuery'
import { downloadCsv } from '@/lib/csv'
import { count } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from './primitives'

export interface Column<T> {
  key: string
  header: string
  cell: (row: T) => React.ReactNode
  sortable?: boolean
  align?: 'left' | 'right'
  hideBelow?: 'md' | 'lg' | 'xl' | '2xl'
  className?: string
  /** CSV value; columns without one are skipped on export. */
  csv?: (row: T) => string | number
  /** Only in the CSV export, not on screen. */
  csvOnly?: boolean
  /** With `prefsKey`: false keeps the column out of the column chooser (always shown). */
  hideable?: boolean
  /** With `prefsKey`: hidden until the person turns it on. */
  defaultHidden?: boolean
}

export interface FilterDef {
  key: string
  label: string
  options: Option[]
  /** select (default), or a date / whole-number input. */
  type?: 'select' | 'date' | 'number'
  /** Shown under "More filters" (opens by itself when one is set). */
  advanced?: boolean
  min?: number
  max?: number
}

export interface RowAction {
  label: string
  icon?: React.ComponentType<{ className?: string }>
  destructive?: boolean
  onSelect: () => void
}

interface DataTableProps<T> {
  fetcher: (p: ListParams) => Promise<Paged<T>>
  columns: Column<T>[]
  rowKey: (r: T) => string
  filters?: FilterDef[]
  /** null: no search box (the list's endpoint has no search). */
  searchPlaceholder?: string | null
  onRowClick?: (r: T) => void
  actions?: (r: T) => RowAction[]
  toolbar?: React.ReactNode
  defaultSort?: { key: string; dir: SortDir }
  pageSize?: number
  reloadSignal?: number
  fixedFilters?: Record<string, string>
  /** Filters to start with (the person can change them). Remount (key) to apply new ones. */
  initialFilters?: Record<string, string>
  exportName?: string
  emptyTitle?: string
  emptyBody?: string
  bulkActions?: (rows: T[], clear: () => void) => React.ReactNode
  rowClassName?: (r: T) => string | undefined
  /** Search and page to start with, and a callback when they or the filters change (URL state). */
  initialSearch?: string
  initialPage?: number
  onQueryChange?: (s: { q: string; page: number; filters: Record<string, string>; sort?: { key: string; dir: SortDir } }) => void
  /** Remembers column visibility and row density in this browser under this key, and shows the column chooser and density toggle. */
  prefsKey?: string
  /** The unfiltered total: shows "Filtered: N of M" while a search or filter is active. */
  filteredOf?: number
  /** Replaces the browser-side CSV export (e.g. a server export) with this, given the current search, filters and sort. */
  onExport?: (params: ListParams) => Promise<void>
  exportLabel?: string
}

interface TablePrefs {
  hidden: string[]
  density: 'comfortable' | 'compact'
}

/** Column and density choices per table, in localStorage (may be unavailable: private mode, blocked storage). */
function useTablePrefs(key: string | undefined, columns: { key: string; defaultHidden?: boolean }[]) {
  const defaults = React.useMemo<TablePrefs>(() => ({ hidden: columns.filter((c) => c.defaultHidden).map((c) => c.key), density: 'comfortable' }), [columns])
  const [prefs, setPrefs] = React.useState<TablePrefs>(defaults)
  React.useEffect(() => {
    if (!key) return
    try {
      const raw = localStorage.getItem(`kdc-table:${key}`)
      if (raw) {
        const saved = JSON.parse(raw) as Partial<TablePrefs>
        const t = setTimeout(() => setPrefs({ hidden: Array.isArray(saved.hidden) ? saved.hidden : defaults.hidden, density: saved.density === 'compact' ? 'compact' : 'comfortable' }), 0)
        return () => clearTimeout(t)
      }
    } catch {
      // Unreadable or blocked: keep the defaults.
    }
  }, [key, defaults])
  const update = React.useCallback(
    (next: TablePrefs) => {
      setPrefs(next)
      if (!key) return
      try {
        localStorage.setItem(`kdc-table:${key}`, JSON.stringify(next))
      } catch {
        // Storage blocked: the choice lasts for this visit.
      }
    },
    [key],
  )
  return [prefs, update] as const
}

/**
 * hideBelow follows the table's own width (container queries), not the window's: beside the
 * sidebar a 1280px window leaves the table ~960px. Roughly the same content width each
 * screen breakpoint was meant for: md 768px, lg 1024, xl 1152, 2xl 1280.
 * Collapsing the sidebar gives the columns back.
 */
const HIDE = { md: 'hidden @3xl:table-cell', lg: 'hidden @5xl:table-cell', xl: 'hidden @6xl:table-cell', '2xl': 'hidden @7xl:table-cell' }
const PAGE_SIZES = [10, 25, 50, 100].map((n) => ({ value: String(n), label: `${n} / page` }))

export function DataTable<T>({ fetcher, columns: allColumns, rowKey, filters, searchPlaceholder = 'Search…', onRowClick, actions, toolbar, defaultSort, pageSize, reloadSignal, fixedFilters, initialFilters, exportName, emptyTitle, emptyBody, bulkActions, rowClassName, initialSearch, initialPage, onQueryChange, prefsKey, filteredOf, onExport, exportLabel = 'Export CSV' }: DataTableProps<T>) {
  const list = useListQuery(fetcher, { pageSize, defaultSort, reloadSignal, fixedFilters, initialFilters, initialSearch, initialPage, onQueryChange })
  const screenColumns = allColumns.filter((c) => !c.csvOnly)
  const [prefs, setPrefs] = useTablePrefs(prefsKey, screenColumns)
  const columns = prefsKey ? screenColumns.filter((c) => c.hideable === false || !prefs.hidden.includes(c.key)) : screenColumns
  const compact = Boolean(prefsKey) && prefs.density === 'compact'
  const basicFilters = filters?.filter((f) => !f.advanced) ?? []
  const advancedFilters = filters?.filter((f) => f.advanced) ?? []
  const advancedActive = advancedFilters.some((f) => list.filters[f.key])
  const [showAdvanced, setShowAdvanced] = React.useState(false)
  const [selected, setSelected] = React.useState<Map<string, T>>(new Map())
  const [exporting, setExporting] = React.useState(false)
  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / list.pageSize))
  const firstLoad = list.loading && !list.data && !list.error

  const clearSelection = React.useCallback(() => setSelected(new Map()), [])
  const pageKeys = rows.map(rowKey)
  const allOnPage = pageKeys.length > 0 && pageKeys.every((k) => selected.has(k))
  const someOnPage = pageKeys.some((k) => selected.has(k))

  const togglePage = () =>
    setSelected((s) => {
      const next = new Map(s)
      rows.forEach((r) => (allOnPage ? next.delete(rowKey(r)) : next.set(rowKey(r), r)))
      return next
    })
  const toggleRow = (r: T) =>
    setSelected((s) => {
      const next = new Map(s)
      if (next.has(rowKey(r))) next.delete(rowKey(r))
      else next.set(rowKey(r), r)
      return next
    })

  async function exportCsv() {
    setExporting(true)
    try {
      if (onExport) {
        await onExport(list.params)
        return
      }
      const all = await fetcher({ ...list.params, page: 1, pageSize: 100000 })
      const cols = allColumns.filter((c) => c.csv)
      downloadCsv(`${exportName}.csv`, cols.map((c) => c.header), all.rows.map((r) => cols.map((c) => c.csv!(r))))
      toast.success(`Exported ${count(all.rows.length)} rows`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setExporting(false)
    }
  }

  return (
    <section className="@container min-w-0 rounded-[20px] bg-white shadow-tile">
      <div className="flex flex-wrap items-center gap-2 p-3">
        {searchPlaceholder !== null ? (
          <div className="relative min-w-[160px] flex-1 basis-44 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" />
            <Input value={list.search} onChange={(e) => list.setSearch(e.target.value)} placeholder={searchPlaceholder} aria-label="Search" className="pl-9" />
          </div>
        ) : null}
        {basicFilters.map((f) => <FilterControl key={f.key} def={f} value={list.filters[f.key] ?? ''} onChange={(v) => list.setFilter(f.key, v)} />)}
        {advancedFilters.length ? (
          <Button variant="ghost" size="sm" onClick={() => setShowAdvanced((x) => !x)} aria-expanded={showAdvanced || advancedActive} aria-label="More filters" title="More filters">
            <SlidersHorizontal />
            <span className="hidden @5xl:inline">More filters</span>
          </Button>
        ) : null}
        {list.activeFilters > 0 ? (
          <>
            {filteredOf !== undefined && list.data ? (
              <span className="tnum text-caption text-ink-500" data-testid="filtered-summary">
                Filtered: {count(total)} of {count(filteredOf)}
              </span>
            ) : null}
            <Button variant="ghost" size="sm" onClick={list.clearAll}>
              <X />
              Clear all
            </Button>
          </>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {toolbar}
          {prefsKey ? (
            <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="secondary" size="icon" aria-label="Choose columns" title="Columns">
                    <Columns3 />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuLabel>Columns</DropdownMenuLabel>
                  {screenColumns
                    .filter((c) => c.hideable !== false)
                    .map((c) => {
                      const shown = !prefs.hidden.includes(c.key)
                      return (
                        <DropdownMenuItem
                          key={c.key}
                          role="menuitemcheckbox"
                          aria-checked={shown}
                          onSelect={(e) => {
                            e.preventDefault()
                            setPrefs({ ...prefs, hidden: shown ? [...prefs.hidden, c.key] : prefs.hidden.filter((k) => k !== c.key) })
                          }}
                        >
                          <Check className={cn(!shown && 'invisible')} />
                          {c.header}
                        </DropdownMenuItem>
                      )
                    })}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setPrefs({ ...prefs, hidden: screenColumns.filter((c) => c.defaultHidden).map((c) => c.key) })}>Reset columns</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                variant="secondary"
                size="icon"
                aria-label={compact ? 'Comfortable rows' : 'Compact rows'}
                title={compact ? 'Comfortable rows' : 'Compact rows'}
                aria-pressed={compact}
                onClick={() => setPrefs({ ...prefs, density: compact ? 'comfortable' : 'compact' })}
              >
                {compact ? <Rows3 /> : <Rows4 />}
              </Button>
            </>
          ) : null}
          {exportName || onExport ? (
            <Button variant="secondary" onClick={exportCsv} disabled={exporting}>
              <Download />
              {exporting ? 'Exporting…' : exportLabel}
            </Button>
          ) : null}
        </div>
        {advancedFilters.length && (showAdvanced || advancedActive) ? (
          <div className="flex w-full flex-wrap items-end gap-2 border-t border-ink-50 pt-2">
            {advancedFilters.map((f) => <FilterControl key={f.key} def={f} value={list.filters[f.key] ?? ''} onChange={(v) => list.setFilter(f.key, v)} labelled />)}
          </div>
        ) : null}
      </div>

      {selected.size > 0 && bulkActions ? (
        <div className="flex flex-wrap items-center gap-2 border-y border-brand-100 bg-brand-50 px-4 py-2">
          <span className="tnum text-body-sm font-medium text-brand-800">{count(selected.size)} selected</span>
          {bulkActions([...selected.values()], clearSelection)}
          <Button variant="ghost" size="sm" onClick={clearSelection}>
            Clear selection
          </Button>
        </div>
      ) : null}

      <div className="scrollbar-thin relative overflow-x-auto" aria-busy={list.loading}>
        <table className={cn('w-full border-separate border-spacing-0 text-left text-body-sm transition-opacity', list.loading && list.data && !list.remembered && 'opacity-55')}>
          <thead>
            <tr>
              {bulkActions ? (
                <th className="w-10 border-y border-ink-50 bg-ink-50/60 pl-4">
                  <Checkbox aria-label="Select all on page" checked={allOnPage ? true : someOnPage ? 'indeterminate' : false} onCheckedChange={togglePage} />
                </th>
              ) : null}
              {columns.map((c) => {
                const active = list.sort?.key === c.key
                return (
                  <th key={c.key} aria-sort={active ? (list.sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined} className={cn('border-y border-ink-50 bg-ink-50/70 px-3 py-2.5 text-[11px] font-semibold tracking-[0.06em] whitespace-nowrap text-ink-400 uppercase first:pl-5 last:pr-5', c.align === 'right' && 'text-right', c.hideBelow && HIDE[c.hideBelow])}>
                    {c.sortable ? (
                      <button type="button" onClick={() => list.toggleSort(c.key)} className={cn('inline-flex items-center gap-1 font-semibold tracking-[0.06em] uppercase hover:text-ink-800', active && 'text-brand-700', c.align === 'right' && 'flex-row-reverse')}>
                        {c.header}
                        {active ? list.sort!.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                )
              })}
              {actions ? <th className="w-10 border-y border-ink-50 bg-ink-50/60 pr-3"><span className="sr-only">Actions</span></th> : null}
            </tr>
          </thead>
          {/* Remounted when the first rows replace the skeleton, so they settle in once (not on every refresh). */}
          <tbody key={firstLoad ? 'loading' : 'rows'} className={firstLoad ? undefined : 'animate-settle-in'}>
            {firstLoad
              ? Array.from({ length: Math.min(list.pageSize, 10) }, (_, i) => (
                  <tr key={i}>
                    <td colSpan={columns.length + 2} className="border-b border-ink-50 px-5 py-3">
                      <Skeleton className="h-6 w-full" />
                    </td>
                  </tr>
                ))
              : rows.map((r) => {
                  const key = rowKey(r)
                  const acts = actions?.(r) ?? []
                  return (
                    <tr key={key} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cn('group', onRowClick && 'cursor-pointer', selected.has(key) ? 'bg-brand-50/50' : 'hover:bg-ink-50/50', rowClassName?.(r))}>
                      {bulkActions ? (
                        <td className="border-b border-ink-50 pl-4" onClick={(e) => e.stopPropagation()}>
                          <Checkbox aria-label="Select row" checked={selected.has(key)} onCheckedChange={() => toggleRow(r)} />
                        </td>
                      ) : null}
                      {columns.map((c) => (
                        <td key={c.key} className={cn('max-w-[280px] border-b border-ink-50 px-3 align-middle', compact ? 'py-1' : 'py-2', 'first:pl-5 last:pr-5', c.align === 'right' && 'tnum text-right', c.hideBelow && HIDE[c.hideBelow], c.className)}>
                          {c.cell(r)}
                        </td>
                      ))}
                      {actions ? (
                        <td className="border-b border-ink-50 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                          {acts.length ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${key}`}>
                                  <MoreHorizontal />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent>
                                {acts.map((a) => (
                                  <DropdownMenuItem key={a.label} destructive={a.destructive} onSelect={a.onSelect}>
                                    {a.icon ? <a.icon /> : null}
                                    {a.label}
                                  </DropdownMenuItem>
                                ))}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  )
                })}
          </tbody>
        </table>
      </div>

      {list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {!list.error && !firstLoad && !list.loading && rows.length === 0 ? (
        <EmptyState
          title={list.activeFilters ? 'No results match your filters' : (emptyTitle ?? 'Nothing here yet')}
          body={list.activeFilters ? 'Try a different search term or clear the filters.' : emptyBody}
          action={list.activeFilters ? <Button variant="secondary" size="sm" onClick={list.clearAll}>Clear filters</Button> : undefined}
        />
      ) : null}

      <footer className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <span className="tnum text-caption text-ink-400" data-testid="pagination-summary">
          {total ? `${count((list.page - 1) * list.pageSize + 1)}–${count(Math.min(list.page * list.pageSize, total))} of ${count(total)}` : '0 results'}
        </span>
        <div className="flex items-center gap-1">
          <Select value={String(list.pageSize)} onValueChange={(v) => list.setPageSize(Number(v))} options={PAGE_SIZES} ariaLabel="Rows per page" className="mr-2 h-8 w-[108px] text-caption" />
          <PagerButton label="First page" disabled={list.page <= 1} onClick={() => list.setPage(1)} icon={ChevronsLeft} />
          <PagerButton label="Previous page" disabled={list.page <= 1} onClick={() => list.setPage(list.page - 1)} icon={ChevronLeft} />
          <span className="tnum px-2 text-caption text-ink-600">
            Page {count(list.page)} of {count(totalPages)}
          </span>
          <PagerButton label="Next page" disabled={list.page >= totalPages} onClick={() => list.setPage(list.page + 1)} icon={ChevronRight} />
          <PagerButton label="Last page" disabled={list.page >= totalPages} onClick={() => list.setPage(totalPages)} icon={ChevronsRight} />
        </div>
      </footer>
    </section>
  )
}

function FilterControl({ def, value, onChange, labelled }: { def: FilterDef; value: string; onChange: (v: string) => void; labelled?: boolean }) {
  if (!def.type || def.type === 'select') {
    const select = <Select value={value} onValueChange={onChange} options={[{ value: '', label: `All ${def.label.toLowerCase()}` }, ...def.options]} ariaLabel={def.label} className="w-auto min-w-[132px] max-w-[190px]" />
    return labelled ? <label className="flex flex-col gap-0.5 text-caption text-ink-500">{def.label}{select}</label> : select
  }
  return (
    <label className="flex flex-col gap-0.5 text-caption text-ink-500">
      {def.label}
      <Input
        type={def.type}
        inputMode={def.type === 'number' ? 'numeric' : undefined}
        min={def.min}
        max={def.max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={def.label}
        className={cn('tnum h-9', def.type === 'number' ? 'w-24' : 'w-40')}
      />
    </label>
  )
}

function PagerButton({ label, disabled, onClick, icon: Icon }: { label: string; disabled: boolean; onClick: () => void; icon: React.ComponentType }) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label={label} disabled={disabled} onClick={onClick}>
      <Icon />
    </Button>
  )
}
