'use client'
import { Plus } from 'lucide-react'
import { Panel, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { count } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { forgetTestCategories } from '@/services/live/labs.service'
import { createCategory, getCategories, updateCategory, type TestCategory } from '@/services/portal/labs'
import { TEST_CATEGORIES } from '@/services/reference.service'
import { openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'

/** Labs → Tests → Categories: the groups the patient app's catalogue is browsed by (live only). */
export function CategoriesPanel({ onChanged }: { onChanged: () => void }) {
  const res = useResource(getCategories)
  const edit = can('labs.edit')
  const done = () => {
    forgetTestCategories()
    res.reload()
    onChanged()
  }
  // The test form's category list: active categories, in their order.
  const sync = (rows: TestCategory[]) => (TEST_CATEGORIES as string[]).splice(0, TEST_CATEGORIES.length, ...rows.filter((c) => c.active).sort((a, b) => a.sort - b.sort).map((c) => c.name))

  const form = (c?: TestCategory) =>
    openForm<{ name: string; slug: string; sort: number; active: boolean }>({
      title: c ? `Edit ${c.name}` : 'Add category',
      fields: [
        { name: 'name', label: 'Name', required: true, full: true },
        ...(c ? [] : [{ name: 'slug', label: 'Slug', placeholder: 'Made from the name', hint: 'Lower-case letters, digits and hyphens. Can’t be changed later.' }]),
        { name: 'sort', label: 'Order', type: 'number', min: 0, max: 1000, hint: 'Lower comes first.' },
        { name: 'active', label: 'Shown in the app', type: 'switch', full: true },
      ],
      initial: c ? { ...c } : { active: true, sort: ((res.data?.length ?? 0) + 1) * 10 },
      submitLabel: c ? 'Save' : 'Add category',
      onSubmit: async (v) => {
        if (c) await act(() => updateCategory(c.slug, { name: v.name, sort: v.sort, active: v.active }), 'Category updated')
        else await act(() => createCategory({ name: v.name, sort: v.sort, active: v.active, ...(v.slug ? { slug: v.slug } : {}) }), 'Category added')
        sync(await getCategories())
        done()
      },
    })

  return (
    <Panel title="Categories" description="Inactive categories are hidden in the patient app; their tests stay." actions={edit ? <Button size="sm" onClick={() => form()}><Plus />Add category</Button> : undefined} flush>
      <SimpleTable
        rows={res.data ? [...res.data].sort((a, b) => a.sort - b.sort) : null}
        loading={res.loading}
        error={res.error}
        onRetry={res.reload}
        rowKey={(c) => c.slug}
        emptyTitle="No categories"
        columns={[
          { key: 'name', header: 'Category', cell: (c) => <span className="font-medium text-ink-800">{c.name}</span> },
          { key: 'slug', header: 'Slug', hideBelow: 'md', cell: (c) => <span className="tnum text-ink-500">{c.slug}</span> },
          { key: 'sort', header: 'Order', align: 'right', cell: (c) => c.sort },
          { key: 'tests', header: 'Tests', align: 'right', cell: (c) => count(c.tests) },
          { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.active ? 'active' : 'inactive'} /> },
        ]}
        actions={edit ? (c) => (
          <>
            <Button variant="ghost" size="sm" onClick={() => form(c)}>Edit</Button>
            <Button variant="ghost" size="sm" onClick={() => fire(async () => { await updateCategory(c.slug, { active: !c.active }); sync(await getCategories()) }, c.active ? 'Category hidden' : 'Category shown', done)}>{c.active ? 'Hide' : 'Show'}</Button>
          </>
        ) : undefined}
      />
    </Panel>
  )
}
