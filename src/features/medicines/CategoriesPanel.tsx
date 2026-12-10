'use client'
import { useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Plus, Power } from 'lucide-react'
import { Panel, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { count } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { createCategory, listCategories, updateCategory, type CategoryInput } from '@/services/medicines.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import type { MedicineCategory } from '@/types'

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
/** The server's limit for a category's sort order. */
const MAX_SORT = 1000

/** Admin → Medicines → Categories: what the patient app's shop is grouped by. */
export function CategoriesPanel({ canEdit, onChanged }: { canEdit: boolean; onChanged: () => void }) {
  const list = useResource(listCategories)
  const [busy, setBusy] = useState(false)
  const rows = list.data
  const done = () => {
    list.reload()
    onChanged()
  }

  const form = (c?: MedicineCategory) =>
    openForm<CategoryInput>({
      title: c ? `Edit ${c.name}` : 'Add category',
      description: c ? 'Renaming keeps its medicines in it.' : 'New categories are active and appear in the patient app once they have medicines.',
      fields: [
        { name: 'name', label: 'Name', required: true, full: true },
        { name: 'slug', label: 'Slug', placeholder: 'Made from the name', hint: 'Lowercase letters, digits and dashes. Used in links.', validate: (v) => (String(v).trim() && !SLUG.test(String(v).trim()) ? 'Use lowercase letters, digits and dashes.' : undefined) },
        { name: 'sort', label: 'Sort order', type: 'number', min: 0, max: MAX_SORT, hint: `0–${MAX_SORT}. Lower comes first.` },
      ],
      initial: c ? { name: c.name, slug: c.slug, sort: c.sort } : { sort: rows?.length ? Math.min(MAX_SORT, Math.max(...rows.map((r) => r.sort)) + 10) : 10 },
      submitLabel: c ? 'Save' : 'Add category',
      onSubmit: async (v) => {
        await act(() => (c ? updateCategory(c.id, { name: v.name, slug: v.slug || undefined, sort: Number(v.sort) }) : createCategory({ name: v.name, slug: v.slug || undefined, sort: Number(v.sort) })), c ? 'Category updated' : 'Category added')
        done()
      },
    })

  /** Hides the category and its medicines from the patient app's shop: asks first. */
  const deactivate = (c: MedicineCategory) =>
    confirmAction({
      title: `Deactivate ${c.name}?`,
      description: `${c.medicineCount === undefined ? 'Its medicines are' : c.medicineCount === 1 ? 'Its 1 medicine is' : `Its ${count(c.medicineCount)} medicines are`} hidden from the patient app’s shop until you activate it again.`,
      confirmLabel: 'Deactivate',
      destructive: true,
      onConfirm: async () => {
        await act(() => updateCategory(c.id, { active: false }), `${c.name} deactivated`)
        done()
      },
    })

  /** Swaps a category with its neighbour; equal sort values are spread out first so the order is explicit. */
  async function move(i: number, dir: -1 | 1) {
    if (!rows) return
    const j = i + dir
    if (j < 0 || j >= rows.length) return
    setBusy(true)
    try {
      // Steps of 10, closer together when that would pass the server's maximum.
      const step = Math.max(1, Math.min(10, Math.floor(MAX_SORT / rows.length)))
      const sorted = rows.map((r, k) => ({ ...r, target: (k + 1) * step }))
      ;[sorted[i].target, sorted[j].target] = [sorted[j].target, sorted[i].target]
      const changes = sorted.filter((r) => r.target !== r.sort)
      await act(async () => {
        for (const r of changes) await updateCategory(r.id, { sort: r.target })
      }, 'Order saved')
      done()
    } catch {
      list.reload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Categories" description="Sorted as the patient app shows them. Inactive categories are hidden there, with their medicines." flush actions={canEdit ? <Button size="sm" onClick={() => form()}><Plus />Add category</Button> : undefined}>
      <SimpleTable
        rows={rows}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rowKey={(c) => c.id}
        caption="Medicine categories"
        emptyTitle="No categories"
        columns={[
          { key: 'name', header: 'Name', cell: (c) => <span className="font-medium text-ink-800">{c.name}</span> },
          { key: 'slug', header: 'Slug', hideBelow: 'md', cell: (c) => <span className="tnum text-ink-500">{c.slug}</span> },
          { key: 'sort', header: 'Sort', align: 'right', hideBelow: 'sm', cell: (c) => c.sort },
          { key: 'count', header: 'Medicines', align: 'right', hideBelow: 'sm', cell: (c) => (c.medicineCount === undefined ? '—' : count(c.medicineCount)) },
          { key: 'active', header: 'Status', cell: (c) => <StatusBadge status={c.active ? 'active' : 'inactive'} /> },
        ]}
        actions={
          canEdit
            ? (c) => {
                const i = rows?.indexOf(c) ?? -1
                return (
                  <span className="inline-flex items-center gap-1">
                    <Button variant="ghost" size="icon-sm" aria-label={`Move ${c.name} up`} disabled={busy || i <= 0} onClick={() => void move(i, -1)}><ArrowUp /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Move ${c.name} down`} disabled={busy || i < 0 || i >= (rows?.length ?? 0) - 1} onClick={() => void move(i, 1)}><ArrowDown /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.name}`} onClick={() => form(c)}><Pencil /></Button>
                    <Button variant="ghost" size="sm" aria-label={`${c.active ? 'Deactivate' : 'Activate'} ${c.name}`} onClick={() => (c.active ? deactivate(c) : fire(() => updateCategory(c.id, { active: true }), `${c.name} activated`, done))}>
                      <Power />
                      <span className="hidden sm:inline">{c.active ? 'Deactivate' : 'Activate'}</span>
                    </Button>
                  </span>
                )
              }
            : undefined
        }
      />
    </Panel>
  )
}
