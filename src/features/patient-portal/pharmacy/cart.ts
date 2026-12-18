'use client'
/**
 * The medicine cart, as the patient app's store/cart.ts: lines (medicine + quantity)
 * and the prescription attached to them (a KDC+ prescription, or an uploaded file).
 * Kept in this browser per signed-in patient (localStorage, keyed by mobile), so two
 * people sharing a computer never see each other's cart. Lines carry a snapshot of the
 * medicine for display; the cart and checkout refresh prices and stock from the server,
 * and the server's bill is what is charged.
 */
import { useEffect } from 'react'
import { create } from 'zustand'
import { useSessionStore } from '@/store/session.store'
import { prescribedCovers, type MedicineView } from '@/services/portal/patient-pharmacy'

/** Up to this many of one medicine per order (the server's MAX_QTY_PER_ITEM). */
export const MAX_QTY = 10
/** Different medicines per order (MAX_LINES). */
export const MAX_LINES = 20

export interface CartLine {
  code: string
  qty: number
  item: MedicineView
}

export type CartRx =
  /** A KDC+ prescription: covers what it lists (items keep their catalogue code, name and composition for the check). */
  | { source: 'kdc'; code: string; label: string; items: { medicineCode?: string | null; name: string; generic: string }[] }
  /** An uploaded prescription: covers everything, verified by the pharmacist before dispatch. */
  | { source: 'upload'; fileId: number; name: string; sizeBytes: number; mime: string; uploadedAt: string }

interface Cart {
  lines: CartLine[]
  rx: CartRx | null
}

interface CartState extends Cart {
  owner: string | null
  ready: boolean
}

const EMPTY: Cart = { lines: [], rx: null }
const keyOf = (owner: string) => `kdc-my-cart:${owner}`

/**
 * The server deletes an uploaded prescription a day after upload unless an order uses it; one
 * older than this is dropped from the cart rather than sent and refused at checkout.
 */
const UPLOAD_KEEP_MS = 23 * 3_600_000
/** An uploaded prescription the server has (or is about to have) thrown away. */
export const isStaleUpload = (rx: CartRx | null | undefined, now = Date.now()) =>
  rx?.source === 'upload' && !(now - new Date(rx.uploadedAt).getTime() < UPLOAD_KEEP_MS)

function read(owner: string): Cart {
  try {
    const raw = window.localStorage.getItem(keyOf(owner))
    if (!raw) return EMPTY
    const c = JSON.parse(raw) as Partial<Cart>
    const lines = Array.isArray(c.lines) ? c.lines.filter((l) => l && typeof l.code === 'string' && l.qty > 0 && l.item) : []
    return { lines, rx: c.rx && !isStaleUpload(c.rx) ? c.rx : null }
  } catch {
    return EMPTY
  }
}

function write(owner: string | null, cart: Cart) {
  if (!owner) return
  try {
    if (!cart.lines.length && !cart.rx) window.localStorage.removeItem(keyOf(owner))
    else window.localStorage.setItem(keyOf(owner), JSON.stringify(cart))
  } catch {
    // Storage full or blocked: the cart still works for this visit.
  }
}

export const useCartStore = create<CartState>(() => ({ ...EMPTY, owner: null, ready: false }))

type SessionLike = { kind?: string; mobile?: string; email?: string } | null | undefined
const ownerOf = (s: SessionLike) => (s?.kind === 'patient' ? (s.mobile ?? s.email ?? null) : null)

/** Makes sure the signed-in patient's saved cart is the one in memory (before reading or changing it). */
function ensureLoaded(owner = ownerOf(useSessionStore.getState().session)) {
  if (!owner || typeof window === 'undefined') return
  const s = useCartStore.getState()
  if (s.owner === owner && s.ready) return
  useCartStore.setState({ ...read(owner), owner, ready: true })
}

/** Applies a change to the current patient's cart and saves it. */
function change(fn: (c: Cart) => Cart) {
  ensureLoaded()
  const s = useCartStore.getState()
  const next = fn({ lines: s.lines, rx: s.rx })
  useCartStore.setState(next)
  write(s.owner, next)
}

const clampQty = (n: number) => Math.max(0, Math.min(MAX_QTY, Math.round(n)))

export const cart = {
  /** Adds `qty` of a medicine (or more of one already in the cart). Returns false when the cart is full. */
  add(item: MedicineView, qty = 1): boolean {
    const s = useCartStore.getState()
    if (!s.lines.some((l) => l.code === item.code) && s.lines.length >= MAX_LINES) return false
    change((c) => {
      const existing = c.lines.find((l) => l.code === item.code)
      return {
        ...c,
        lines: existing ? c.lines.map((l) => (l.code === item.code ? { code: l.code, qty: clampQty(l.qty + qty), item } : l)) : [...c.lines, { code: item.code, qty: clampQty(qty), item }],
      }
    })
    return true
  },
  setQty(code: string, qty: number) {
    const q = clampQty(qty)
    change((c) => ({ ...c, lines: q <= 0 ? c.lines.filter((l) => l.code !== code) : c.lines.map((l) => (l.code === code ? { ...l, qty: q } : l)) }))
  },
  remove(code: string) {
    change((c) => ({ ...c, lines: c.lines.filter((l) => l.code !== code) }))
  },
  /** Fresh prices and stock from the server, keeping quantities. */
  refresh(items: MedicineView[]) {
    change((c) => ({ ...c, lines: c.lines.map((l) => ({ ...l, item: items.find((i) => i.code === l.code) ?? l.item })) }))
  },
  /**
   * Everything on a prescription that is sold, linked to it (the app's addPrescribed). An uploaded
   * prescription already on the cart stays (it covers everything, and the patient chose it).
   */
  addPrescribed(items: MedicineView[], rx: CartRx) {
    change((c) => ({
      rx: c.rx?.source === 'upload' && !isStaleUpload(c.rx) ? c.rx : rx,
      lines: [...c.lines, ...items.filter((m) => !c.lines.some((l) => l.code === m.code)).slice(0, Math.max(0, MAX_LINES - c.lines.length)).map((item) => ({ code: item.code, qty: 1, item }))],
    }))
  },
  /**
   * Adds several medicines at once (ordering a past order again): each up to MAX_QTY, new lines
   * only while there's room. Says what was added, capped or left out.
   */
  addMany(wanted: { item: MedicineView; qty: number }[]): { added: number; capped: string[]; full: string[] } {
    ensureLoaded()
    const out = { added: 0, capped: [] as string[], full: [] as string[] }
    change((c) => {
      const lines = [...c.lines]
      for (const { item, qty } of wanted) {
        const i = lines.findIndex((l) => l.code === item.code)
        if (i < 0 && lines.length >= MAX_LINES) {
          out.full.push(item.name)
          continue
        }
        const have = i < 0 ? 0 : lines[i].qty
        const next = clampQty(have + qty)
        if (next < have + qty) out.capped.push(item.name)
        if (next > have) out.added++
        if (i < 0) lines.push({ code: item.code, qty: next, item })
        else lines[i] = { code: item.code, qty: next, item }
      }
      return { ...c, lines }
    })
    return out
  },
  attach(rx: CartRx | null) {
    change((c) => ({ ...c, rx }))
  },
  clear() {
    change(() => EMPTY)
  },
}

/**
 * The signed-in patient's cart. Loads it from the browser on first use (after
 * hydration, so the server-rendered page and the first client render agree) and
 * switches when a different patient signs in.
 */
export function useCart() {
  const owner = useSessionStore((s) => ownerOf(s.session))
  const state = useCartStore()
  useEffect(() => ensureLoaded(owner), [owner])
  const count = state.lines.reduce((n, l) => n + l.qty, 0)
  return { lines: state.lines, rx: state.rx, ready: state.ready && state.owner === owner, count }
}

/** Keeps carts in step across tabs of the same browser. */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    const { owner } = useCartStore.getState()
    if (owner && e.key === keyOf(owner)) useCartStore.setState(read(owner))
  })
}

/** The quantity of a medicine in the cart (0 when it isn't). */
export const useQtyInCart = (code: string) => useCartStore((s) => s.lines.find((l) => l.code === code)?.qty ?? 0)

/**
 * Whether the cart's prescription medicines are covered (the app's domain/catalogue.ts
 * rxCoverage, with the server's matching): an upload covers everything (the pharmacist
 * checks it), a KDC+ prescription only what it lists.
 */
export function rxCoverage(lines: CartLine[], rx: CartRx | null): { required: boolean; covered: boolean; missing: MedicineView[] } {
  const rxItems = lines.map((l) => l.item).filter((m) => m.rxRequired)
  if (!rxItems.length) return { required: false, covered: true, missing: [] }
  if (rx?.source === 'upload' && !isStaleUpload(rx)) return { required: true, covered: true, missing: [] }
  const missing = rx?.source === 'kdc' ? rxItems.filter((m) => !rx.items.some((i) => prescribedCovers(i, m))) : rxItems
  return { required: true, covered: missing.length === 0, missing }
}

/** What the order sends to cover its prescription medicines. */
export const rxPayload = (rx: CartRx | null): { prescriptionCodes?: string[]; prescriptionFileIds?: number[] } =>
  !rx ? {} : rx.source === 'kdc' ? { prescriptionCodes: [rx.code] } : { prescriptionFileIds: [rx.fileId] }
