import type { Article, Banner, CmsPage, Faq, ListParams, PublishStatus } from '@/types'
import { ApiError } from '@/lib/api/errors'
import { nowIso } from '@/lib/clock'
import { audit, byId, commit, db, nextId, query, respond } from './core'

/** GET /v1/content/banners */
export const listBanners = (params: ListParams) => respond(() => query(db().banners, params, { search: ['title', 'placement', 'id'] }))
/** GET /v1/content/articles */
export const listArticles = (params: ListParams) => respond(() => query(db().articles, params, { search: ['title', 'category', 'author', 'id'] }))
/** GET /v1/content/faqs */
export const listFaqs = (params: ListParams) => respond(() => query(db().faqs, params, { search: ['question', 'answer', 'topic', 'id'] }))

/** GET /v1/content/pages */
export const listPages = (params: ListParams) => respond(() => query(db().pages, params, { search: ['title', 'slug'] }))

type Collection = 'banners' | 'articles' | 'faqs' | 'pages'
const PREFIX: Record<Exclude<Collection, 'pages'>, string> = { banners: 'KDC-BN-', articles: 'KDC-AR-', faqs: 'KDC-FQ-' }

function upsert<T extends { id: string }>(collection: Exclude<Collection, 'pages'>, id: string | null, input: object, extra: object = {}): T {
  const d = db()
  const rows = d[collection] as unknown as T[]
  if (id) {
    const row = byId(rows, id)
    Object.assign(row, input, extra)
    commit(collection)
    audit('Updated content', id)
    return row
  }
  const row = { ...input, ...extra, id: nextId(PREFIX[collection], rows) } as unknown as T
  rows.unshift(row)
  commit(collection)
  audit('Created content', row.id)
  return row
}

export type BannerInput = Omit<Banner, 'id' | 'clicks'>
export type ArticleInput = Omit<Article, 'id' | 'reads' | 'updatedAt'> & { /** Live only: the article text (paragraphs separated by a blank line). */ body?: string }
export type FaqInput = Omit<Faq, 'id' | 'updatedAt'>
export type PageInput = Omit<CmsPage, 'id' | 'updatedAt'> & { create?: boolean }

/** POST /v1/content/banners, PATCH /v1/content/banners/:id */
export const saveBanner = (id: string | null, input: BannerInput) => respond(() => upsert<Banner>('banners', id, input, id ? {} : { clicks: 0 }))
/** POST /v1/content/articles, PATCH /v1/content/articles/:id */
export const saveArticle = (id: string | null, input: ArticleInput) => respond(() => upsert<Article>('articles', id, input, id ? { updatedAt: nowIso() } : { updatedAt: nowIso(), reads: 0 }))
/** POST /v1/content/faqs, PATCH /v1/content/faqs/:id */
export const saveFaq = (id: string | null, input: FaqInput) => respond(() => upsert<Faq>('faqs', id, input, { updatedAt: nowIso() }))

/** PUT /v1/content/pages: one page per slug and app; saving the same pair replaces it. */
export const savePage = ({ create, ...input }: PageInput) =>
  respond(() => {
    const d = db()
    const id = `${input.slug}:${input.audience}`
    const page: CmsPage = { ...input, id, updatedAt: nowIso() }
    const at = d.pages.findIndex((p) => p.id === id)
    if (create && at >= 0) throw new ApiError('A page with this address already exists for this app. Edit that page instead.', 409)
    if (at >= 0) d.pages[at] = page
    else d.pages.unshift(page)
    commit('pages')
    audit(at >= 0 ? 'Updated content' : 'Created content', id)
    return page
  })

/** POST /v1/content/:collection/:id/status */
export const setContentStatus = (collection: Collection, id: string, status: PublishStatus) =>
  respond(() => {
    const row = byId(db()[collection] as { id: string; status: PublishStatus }[], id)
    row.status = status
    commit(collection)
    audit(`Set content to ${status}`, id)
    return true
  })

/** DELETE /v1/content/:collection/:id */
export const deleteContent = (collection: Collection, id: string) =>
  respond(() => {
    const d = db()
    ;(d[collection] as { id: string }[]) = (d[collection] as { id: string }[]).filter((r) => r.id !== id)
    commit(collection)
    audit('Deleted content', id)
    return true
  })
