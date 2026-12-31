'use client'
import { Archive, Eye, Pencil, Plus, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { count, date, fromDateTimeInputs, toDateInput } from '@/lib/format'
import { nowIso, DAY } from '@/lib/clock'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { LIVE } from '@/lib/api/config'
import { deleteContent, listArticles, listBanners, listFaqs, listPages, saveArticle, saveBanner, saveFaq, savePage, setContentStatus, type ArticleInput, type BannerInput, type FaqInput } from '@/services/content.service'
import { confirmAction, openForm, type FormField } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Article, Banner, CmsPage, Faq, PublishStatus } from '@/types'

const STATUS = opts(['draft', 'published', 'archived'])
const statusFilter: FilterDef = { key: 'status', label: 'Statuses', options: STATUS }
// The API calls the KDC+ Plus page's placement "Membership"; people see "Subscription".
const placementLabel = (p: string) => (p === 'Membership' ? 'Subscription' : p)
const PLACEMENTS = plainOpts(['Home hero', 'Pharmacy top', 'Diagnostics top', 'Membership']).map((o) => ({ ...o, label: placementLabel(o.value) }))
const CATEGORIES = plainOpts(['Heart Health', 'Diabetes', 'Women’s Health', 'Preventive Care', 'Using KDC+'])
const TOPICS = plainOpts(['Appointments', 'Payments & Refunds', 'Video Consultation', 'Pharmacy', 'Diagnostics', 'Account & Privacy', 'KDC+ Plus'])

const AUDIENCES = [{ value: 'all', label: 'All apps' }, { value: 'patient', label: 'Patient app' }, { value: 'doctor', label: 'Doctor app' }, { value: 'agent', label: 'Agent app' }]
const audienceLabel = (a: string) => AUDIENCES.find((o) => o.value === a)?.label ?? a

/** A page's sections as one text: each "## Heading" line starts a section, the lines under it are its body. */
const sectionsToText = (sections: CmsPage['sections']) => sections.map((x) => `## ${x.heading}\n${x.body}`).join('\n\n')
function textToSections(text: string): CmsPage['sections'] {
  const sections: CmsPage['sections'] = []
  for (const line of text.split('\n')) {
    const heading = /^##\s+(.+)$/.exec(line.trim())
    if (heading) sections.push({ heading: heading[1].trim(), body: '' })
    else if (sections.length) sections[sections.length - 1].body += `${line}\n`
  }
  return sections.map((x) => ({ heading: x.heading, body: x.body.trim() }))
}

type Collection = 'banners' | 'articles' | 'faqs' | 'pages'

export function ContentScreen() {
  const [signal, reload] = useReloader()
  const [tab, setTab] = useState('banners')

  // Every content change is content.edit's; publishing also needs content.approve (checked again on the server).
  const canEdit = can('content.edit')
  const canPublish = can('content.approve')
  const statusField = (full?: boolean): FormField => ({ name: 'status', label: 'Status', type: 'select', required: true, full, options: canPublish ? STATUS : STATUS.filter((o) => o.value !== 'published'), ...(canPublish ? {} : { hint: 'Publishing needs content approval rights: save as a draft for review (saving a published item unpublishes it).' }) })
  // Without content.approve a published item can't be saved as 'published' (403), and that option isn't offered: start it as a draft.
  const editableStatus = (s: PublishStatus): PublishStatus => (canPublish || s !== 'published' ? s : 'draft')
  const statusActions = (collection: Collection, row: { id: string; status: PublishStatus }, title: string): RowAction[] => !canEdit ? [] : [
    ...(row.status !== 'published' && canPublish ? [{ label: 'Publish', icon: Send, onSelect: () => fire(() => setContentStatus(collection, row.id, 'published'), 'Published', reload) }] : []),
    ...(row.status === 'published' ? [{ label: 'Unpublish', icon: Eye, onSelect: () => fire(() => setContentStatus(collection, row.id, 'draft'), 'Moved to draft', reload) }] : []),
    ...(row.status !== 'archived' ? [{ label: 'Archive', icon: Archive, onSelect: () => fire(() => setContentStatus(collection, row.id, 'archived'), 'Archived', reload) }] : []),
    { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => confirmAction({ title: `Delete “${title}”?`, confirmLabel: 'Delete', destructive: true, onConfirm: async () => { await act(() => deleteContent(collection, row.id), 'Deleted'); reload() } }) },
  ]

  const bannerForm = (b?: Banner) => {
    const end = new Date(new Date(nowIso()).getTime() + 30 * DAY).toISOString()
    openForm<Omit<BannerInput, 'startsAt' | 'endsAt'> & { start: string; end: string }>({
      title: b ? 'Edit banner' : 'New banner',
      fields: [
        { name: 'title', label: 'Headline', required: true, full: true },
        { name: 'placement', label: 'Placement', type: 'select', required: true, options: PLACEMENTS },
        { name: 'link', label: 'Link', required: true, placeholder: '/app/offers' },
        { name: 'start', label: 'Starts', type: 'date', required: true },
        { name: 'end', label: 'Ends', type: 'date', required: true, validate: (v, all) => (String(v) < String(all.start) ? 'End date must be after the start date.' : undefined) },
        statusField(),
      ],
      initial: b ? { ...b, status: editableStatus(b.status), start: toDateInput(b.startsAt), end: toDateInput(b.endsAt) } : { status: 'draft', link: '/app/offers', start: toDateInput(nowIso()), end: toDateInput(end) },
      submitLabel: b ? 'Save banner' : 'Create banner',
      onSubmit: async ({ start, end: endDate, ...v }) => { await act(() => saveBanner(b?.id ?? null, { ...v, startsAt: fromDateTimeInputs(start, '00:00'), endsAt: fromDateTimeInputs(endDate, '23:59') }), b ? 'Banner updated' : 'Banner created'); reload() },
    })
  }
  const articleForm = (a?: Article) =>
    openForm<ArticleInput>({
      title: a ? 'Edit article' : 'New article',
      fields: [
        { name: 'title', label: 'Title', required: true, full: true },
        { name: 'category', label: 'Category', type: 'select', required: true, options: CATEGORIES },
        { name: 'author', label: 'Author', required: true, placeholder: 'Dr. Arjun Mehta' },
        { name: 'summary', label: 'Summary', type: 'textarea', required: true, full: true },
        ...(LIVE ? [{ name: 'body' as const, label: 'Article text', type: 'textarea' as const, required: !a, full: true, hint: a ? 'Leave empty to keep the current text.' : 'Paragraphs separated by a blank line.' }] : []),
        statusField(true),
      ],
      initial: a ? { ...a, status: editableStatus(a.status) } : { status: 'draft' },
      submitLabel: a ? 'Save article' : 'Create article',
      onSubmit: async (v) => { await act(() => saveArticle(a?.id ?? null, v), a ? 'Article updated' : 'Article created'); reload() },
    })
  const faqForm = (f?: Faq) =>
    openForm<FaqInput>({
      title: f ? 'Edit FAQ' : 'New FAQ',
      fields: [
        { name: 'question', label: 'Question', required: true, full: true },
        { name: 'answer', label: 'Answer', type: 'textarea', required: true, full: true },
        { name: 'topic', label: 'Topic', type: 'select', required: true, options: TOPICS },
        statusField(),
      ],
      initial: f ? { ...f, status: editableStatus(f.status) } : { status: 'draft' },
      submitLabel: f ? 'Save FAQ' : 'Create FAQ',
      onSubmit: async (v) => { await act(() => saveFaq(f?.id ?? null, v), f ? 'FAQ updated' : 'FAQ created'); reload() },
    })

  // Legal and help pages (privacy policy, terms, …), read by the apps and the patient portal at /pages/:slug.
  const pageForm = (pg?: CmsPage) =>
    openForm<{ slug?: string; audience?: CmsPage['audience']; title: string; text: string; status: PublishStatus }>({
      title: pg ? `Edit “${pg.title}”` : 'New page',
      fields: [
        // The slug and app identify a page: changing them would make a new one, so they're fixed once created.
        ...(pg ? [] : [
          { name: 'slug', label: 'Address', required: true, placeholder: 'privacy-policy', hint: 'Lower-case words and dashes; the page is at /pages/<address>.', validate: (v: unknown) => (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(v)) ? undefined : 'Use lower-case letters, digits and dashes.') },
          { name: 'audience', label: 'App', type: 'select' as const, required: true, options: AUDIENCES },
        ]),
        { name: 'title', label: 'Title', required: true, full: true },
        { name: 'text', label: 'Sections', type: 'textarea', required: true, full: true, hint: 'Start each section with a line “## Heading”; the text below it is the section.', validate: (v) => (textToSections(String(v)).some((x) => x.body) ? undefined : 'Add at least one “## Heading” line with text under it.') },
        statusField(),
      ],
      initial: pg ? { title: pg.title, text: sectionsToText(pg.sections), status: editableStatus(pg.status) } : { audience: 'all', status: 'draft', text: '## \n' },
      submitLabel: pg ? 'Save page' : 'Create page',
      onSubmit: async ({ text, ...v }) => {
        const sections = textToSections(text).filter((x) => x.body)
        await act(() => savePage({ slug: pg?.slug ?? v.slug!, audience: pg?.audience ?? v.audience ?? 'all', title: v.title, status: v.status, sections, ...(pg ? {} : { create: true }) }), pg ? 'Page updated' : 'Page created')
        reload()
      },
    })

  const bannerColumns: Column<Banner>[] = [
    { key: 'title', header: 'Banner', sortable: !LIVE, cell: (b) => <span className="font-medium text-ink-800">{b.title}</span>, csv: (b) => b.title },
    { key: 'placement', header: 'Placement', sortable: !LIVE, hideBelow: 'md', cell: (b) => placementLabel(b.placement), csv: (b) => placementLabel(b.placement) },
    { key: 'startsAt', header: 'Runs', sortable: !LIVE, hideBelow: 'lg', cell: (b) => <span className="whitespace-nowrap">{date(b.startsAt)} – {date(b.endsAt)}</span>, csv: (b) => date(b.startsAt) },
    { key: 'clicks', header: 'Clicks', sortable: !LIVE, align: 'right', cell: (b) => count(b.clicks), csv: (b) => b.clicks },
    { key: 'status', header: 'Status', sortable: !LIVE, cell: (b) => <StatusBadge status={b.status} />, csv: (b) => b.status },
  ]
  const articleColumns: Column<Article>[] = [
    { key: 'title', header: 'Article', sortable: !LIVE, cell: (a) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{a.title}</div><div className="truncate text-caption text-ink-400">{a.author}</div></div>, csv: (a) => a.title },
    { key: 'category', header: 'Category', sortable: !LIVE, hideBelow: 'md', cell: (a) => a.category, csv: (a) => a.category },
    { key: 'updatedAt', header: 'Updated', sortable: !LIVE, hideBelow: 'lg', cell: (a) => <span className="whitespace-nowrap">{date(a.updatedAt)}</span>, csv: (a) => date(a.updatedAt) },
    { key: 'reads', header: 'Reads', sortable: !LIVE, align: 'right', cell: (a) => count(a.reads), csv: (a) => a.reads },
    { key: 'status', header: 'Status', sortable: !LIVE, cell: (a) => <StatusBadge status={a.status} />, csv: (a) => a.status },
  ]
  const faqColumns: Column<Faq>[] = [
    { key: 'question', header: 'Question', sortable: !LIVE, cell: (f) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{f.question}</div><div className="truncate text-caption text-ink-400">{f.answer}</div></div>, csv: (f) => f.question },
    { key: 'topic', header: 'Topic', sortable: !LIVE, hideBelow: 'md', cell: (f) => f.topic, csv: (f) => f.topic },
    { key: 'updatedAt', header: 'Updated', sortable: !LIVE, hideBelow: 'lg', cell: (f) => <span className="whitespace-nowrap">{date(f.updatedAt)}</span>, csv: (f) => date(f.updatedAt) },
    { key: 'status', header: 'Status', sortable: !LIVE, cell: (f) => <StatusBadge status={f.status} />, csv: (f) => f.status },
  ]

  const pageColumns: Column<CmsPage>[] = [
    { key: 'title', header: 'Page', cell: (p) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{p.title}</div><div className="truncate text-caption text-ink-400">/pages/{p.slug}</div></div>, csv: (p) => p.title },
    { key: 'audience', header: 'App', hideBelow: 'md', cell: (p) => audienceLabel(p.audience), csv: (p) => p.audience },
    { key: 'sections', header: 'Sections', align: 'right', hideBelow: 'md', cell: (p) => count(p.sections.length), csv: (p) => p.sections.length },
    { key: 'updatedAt', header: 'Updated', hideBelow: 'lg', cell: (p) => <span className="whitespace-nowrap">{date(p.updatedAt)}</span>, csv: (p) => date(p.updatedAt) },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} />, csv: (p) => p.status },
  ]

  const addLabel = tab === 'banners' ? 'New banner' : tab === 'articles' ? 'New article' : tab === 'faqs' ? 'New FAQ' : 'New page'
  const add = () => (tab === 'banners' ? bannerForm() : tab === 'articles' ? articleForm() : tab === 'faqs' ? faqForm() : pageForm())

  return (
    <>
      <PageHeader title="Content management" description="What people see in the apps: banners, articles, FAQs and legal pages." actions={canEdit ? <Button onClick={add}><Plus />{addLabel}</Button> : undefined} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="banners">Banners</TabsTrigger>
          <TabsTrigger value="articles">Articles</TabsTrigger>
          <TabsTrigger value="faqs">FAQs</TabsTrigger>
          <TabsTrigger value="pages">Pages</TabsTrigger>
        </TabsList>
        <TabsContent value="banners"><DataTable fetcher={listBanners} columns={bannerColumns} rowKey={(r) => r.id} filters={[statusFilter, { key: 'placement', label: 'Placements', options: PLACEMENTS }]} searchPlaceholder="Search banners" onRowClick={canEdit ? bannerForm : undefined} actions={(r) => [...(canEdit ? [{ label: 'Edit', icon: Pencil, onSelect: () => bannerForm(r) }] : []), ...statusActions('banners', r, r.title)]} reloadSignal={signal} exportName="kdc-banners" emptyTitle="No banners" /></TabsContent>
        <TabsContent value="articles"><DataTable fetcher={listArticles} columns={articleColumns} rowKey={(r) => r.id} filters={[statusFilter, { key: 'category', label: 'Categories', options: CATEGORIES }]} searchPlaceholder="Search articles" onRowClick={canEdit ? articleForm : undefined} actions={(r) => [...(canEdit ? [{ label: 'Edit', icon: Pencil, onSelect: () => articleForm(r) }] : []), ...statusActions('articles', r, r.title)]} reloadSignal={signal} defaultSort={{ key: 'updatedAt', dir: 'desc' }} exportName="kdc-articles" emptyTitle="No articles" /></TabsContent>
        <TabsContent value="faqs"><DataTable fetcher={listFaqs} columns={faqColumns} rowKey={(r) => r.id} filters={[statusFilter, { key: 'topic', label: 'Topics', options: TOPICS }]} searchPlaceholder="Search FAQs" onRowClick={canEdit ? faqForm : undefined} actions={(r) => [...(canEdit ? [{ label: 'Edit', icon: Pencil, onSelect: () => faqForm(r) }] : []), ...statusActions('faqs', r, r.question)]} reloadSignal={signal} exportName="kdc-faqs" emptyTitle="No FAQs" /></TabsContent>
        <TabsContent value="pages"><DataTable fetcher={listPages} columns={pageColumns} rowKey={(r) => r.id} filters={[statusFilter]} searchPlaceholder="Search pages" onRowClick={canEdit ? pageForm : undefined} actions={(r) => [...(canEdit ? [{ label: 'Edit', icon: Pencil, onSelect: () => pageForm(r) }] : []), ...statusActions('pages', r, r.title)]} reloadSignal={signal} exportName="kdc-pages" emptyTitle="No pages" /></TabsContent>
      </Tabs>
    </>
  )
}
