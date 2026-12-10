'use client'
/**
 * Booking lab tests, the app's flow on one page: tests → lab → collection → slot →
 * people → payment. The server prices and validates the booking (lab prices, lab-visit
 * discount, member rate, home collection fee, pincode coverage, window capacity); the
 * summary here is the same arithmetic so nothing changes at the last step.
 */
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Banknote, Building2, CalendarDays, Check, ChevronDown, ChevronRight, CreditCard, FlaskConical, Home, Loader2, MapPin, Plus, ShieldCheck, Star, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { num } from '@/services/portal/patient'
import {
  bookLabTests,
  cancelLabBooking,
  CLOSED_TEXT,
  dayClosedText,
  dayParts,
  diagnosticsRate,
  getLabBooking,
  getPatientConfig,
  getTest,
  istDays,
  labSlots,
  needsFasting,
  paramsText,
  reportTime,
  searchLabs,
  startsFrom,
  windowText,
  type CollectionMethod,
  type LabBooking,
  type LabOffer,
  type LabWindow,
} from '@/services/portal/patient-labs'
import { newIdempotencyKey, payFor } from '../checkout'
import { AddressPicker, addressText, listAddresses, MemberPicker, type AddressView } from '../shared/pickers'
import { Badge, EmptyState, FlowLayout, PageHeader, Section, Stepper, SummaryCard, Tile, rupees, type SummaryRow } from '../ui/premium'
import { useCartHydration, useLabCart } from './cart'
import { placeOf } from './place'
import { LabsTabs, Price } from './ui'

const STEPS = ['Tests', 'Lab', 'Collection', 'Slot', 'People', 'Payment']
const MAX_PEOPLE = 6
const DAYS = 7
/** The unpaid hold made for the current choices, kept for this tab so a refresh doesn't make a second one. */
const HOLD_KEY = 'kdc-portal-lab-hold'

type Pay = 'online' | 'cash'
interface Held {
  key: string
  code: string
  idempotencyKey: string
}
const readHeld = (): Held | null => {
  try {
    return JSON.parse(sessionStorage.getItem(HOLD_KEY) ?? 'null') as Held | null
  } catch {
    return null
  }
}
const writeHeld = (h: Held | null) => {
  try {
    if (h) sessionStorage.setItem(HOLD_KEY, JSON.stringify(h))
    else sessionStorage.removeItem(HOLD_KEY)
  } catch {}
}

/**
 * The booking request's Idempotency-Key for these choices, kept for this tab: a retry after a
 * timeout (or a refresh mid-request) gets the first booking back instead of booking twice.
 */
const BOOK_KEY = 'kdc-portal-lab-book-key'
function bookingKey(choice: string): string {
  try {
    const k = JSON.parse(sessionStorage.getItem(BOOK_KEY) ?? 'null') as { choice: string; key: string } | null
    if (k?.choice === choice) return k.key
  } catch {}
  const key = newIdempotencyKey()
  try {
    sessionStorage.setItem(BOOK_KEY, JSON.stringify({ choice, key }))
  } catch {}
  return key
}
const forgetBookingKey = () => {
  try {
    sessionStorage.removeItem(BOOK_KEY)
  } catch {}
}

/**
 * The flow's step and choices live in the URL (?step=&lab=&m=&addr=&date=&win=&who=&pay=), so a
 * refresh keeps them, each step is a history entry (browser Back goes to the previous step), and
 * the "add an address / family member" links can bring the patient back here (?next=).
 */
function useFlowQuery() {
  const params = useSearchParams()
  const write = useCallback((patch: Record<string, string | number | null | undefined>, push = false) => {
    const p = new URLSearchParams(window.location.search)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined || v === '' || (k === 'step' && v === 0)) p.delete(k)
      else p.set(k, String(v))
    }
    saveDraft(p)
    const url = `${window.location.pathname}?${p.toString().replace(/%2C/g, ',')}`
    if (url === `${window.location.pathname}${window.location.search}`) return
    if (push) window.history.pushState(null, '', url)
    else window.history.replaceState(null, '', url)
  }, [])
  // Back to an earlier step's history entry: that entry's URL predates later choices, so bring them back from this tab's draft.
  const search = params.toString()
  useEffect(() => {
    const p = new URLSearchParams(search)
    const draft = readDraft()
    if (!draft || draft.get('tests') !== p.get('tests')) return
    let changed = false
    for (const k of CHOICES) {
      const v = draft.get(k)
      if (v !== p.get(k)) {
        if (v === null) p.delete(k)
        else p.set(k, v)
        changed = true
      }
    }
    if (changed) window.history.replaceState(null, '', `${window.location.pathname}?${p.toString().replace(/%2C/g, ',')}`)
  }, [search])
  return { params, write }
}

/** The choices that outlive a step's history entry (the step itself is the entry). */
const CHOICES = ['lab', 'm', 'addr', 'date', 'win', 'who', 'pay'] as const
const DRAFT_KEY = 'kdc-portal-lab-draft'
function saveDraft(p: URLSearchParams) {
  try {
    const d = new URLSearchParams()
    if (p.get('tests')) d.set('tests', p.get('tests')!)
    for (const k of CHOICES) if (p.get(k)) d.set(k, p.get(k)!)
    sessionStorage.setItem(DRAFT_KEY, d.toString())
  } catch {}
}
function readDraft(): URLSearchParams | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    return raw ? new URLSearchParams(raw) : null
  } catch {
    return null
  }
}
const clearDraft = () => {
  try {
    sessionStorage.removeItem(DRAFT_KEY)
  } catch {}
}

export function BookTestsScreen() {
  useCartHydration()
  const router = useRouter()
  const { params, write } = useFlowQuery()
  const codes = useMemo(() => [...new Set((params.get('tests') ?? '').split(',').map((s) => s.trim()).filter(Boolean))].slice(0, 10), [params])
  const codesKey = codes.join(',')

  const addresses = useResource(listAddresses)
  // "Starts from" prices: the cheapest lab in the patient's (default address) city.
  const homeCity = addresses.data ? ((addresses.data.find((a) => a.isDefault) ?? addresses.data[0])?.city ?? '') : null
  const loadTests = useCallback(() => (homeCity === null ? new Promise<never>(() => undefined) : Promise.all(codes.map((c) => getTest(c, homeCity)))), [codes, homeCity])
  const tests = useResource(loadTests, `${codesKey}|${homeCity}`)
  const config = useResource(getPatientConfig)
  const rate = useResource(diagnosticsRate)

  // The choices, from the URL.
  const urlStep = Math.min(5, Math.max(0, Math.trunc(Number(params.get('step')) || 0)))
  const labCode = params.get('lab')
  const methodPick: CollectionMethod = params.get('m') === 'visit' ? 'lab_visit' : 'home_collection'
  const addressId = Number(params.get('addr')) || null
  const datePick = params.get('date')
  const winTime = params.get('win')
  const whoParam = params.get('who') ?? ''
  const memberIds = useMemo(() => [...new Set(whoParam.split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX_PEOPLE), [whoParam])
  const payPick: Pay = params.get('pay') === 'cash' ? 'cash' : 'online'
  const setLabCode = (code: string) => write({ lab: code, date: null, win: null })
  const setMethod = (m: CollectionMethod) => write({ m: m === 'lab_visit' ? 'visit' : null, pay: null })
  const setDate = (d: string) => write({ date: d, win: null })
  const setPay = (p: Pay) => write({ pay: p === 'cash' ? 'cash' : null })

  const [busy, setBusy] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)
  const submitting = useRef(false)
  const topRef = useRef<HTMLDivElement>(null)

  // Keep the cart in step with the booking's tests (removing one here removes it there).
  useEffect(() => {
    if (!tests.data) return
    const cart = useLabCart.getState()
    for (const t of tests.data) cart.add(t)
  }, [tests.data])

  const removeTest = (code: string) => {
    useLabCart.getState().remove(code)
    const next = codes.filter((c) => c !== code)
    if (!next.length) return router.replace('/my/lab-tests/search')
    write({ tests: next.join(','), lab: null, date: null, win: null })
  }

  /* ---------------------------------------------------------------- labs */
  const defaultAddress = addresses.data ? (addresses.data.find((a) => a.isDefault) ?? addresses.data[0] ?? null) : null
  const address = (addressId ? addresses.data?.find((a) => a.id === addressId) : null) ?? null
  const place = placeOf(address ?? defaultAddress)
  const pin = place.pincode
  const placeKey = `${place.city ?? ''}|${place.at ? `${place.at.lat},${place.at.lng}` : ''}|${pin ?? ''}`
  const loadLabs = useCallback(async () => {
    if (!codes.length) return { all: [] as LabOffer[], home: new Set<string>(), inCity: null }
    // Every lab offering the tests; which of them collect at home at the PIN; which are in the address's city (the app's loadLabsFor).
    const [all, home, inCity] = await Promise.all([
      searchLabs({ tests: codes, at: place.at }),
      pin ? searchLabs({ tests: codes, method: 'home_collection', pincode: pin }).catch(() => [] as LabOffer[]) : Promise.resolve([] as LabOffer[]),
      place.city ? searchLabs({ tests: codes, city: place.city, at: place.at }).catch(() => null) : Promise.resolve(null),
    ])
    return { all, home: new Set(home.map((l) => l.code)), inCity: inCity ? new Set(inCity.map((l) => l.code)) : null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codes, placeKey])
  const labs = useResource(loadLabs, addresses.data ? `${codesKey}|${placeKey}` : 'wait')
  const [sort, setSort] = useState<'price' | 'rating' | 'report' | 'nearest'>('price')
  const sortedLabs = useMemo(() => {
    const l = [...(labs.data?.all ?? [])]
    if (sort === 'rating') l.sort((a, b) => num(b.rating) - num(a.rating))
    else if (sort === 'report') l.sort((a, b) => a.reportHours - b.reportHours)
    else if (sort === 'nearest') l.sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9))
    else l.sort((a, b) => num(a.price) - num(b.price))
    // Labs that collect at home at the address's PIN first.
    const home = labs.data?.home
    if (pin && home) l.sort((a, b) => Number(!home.has(a.code)) - Number(!home.has(b.code)))
    return l
  }, [labs.data, sort, pin])
  // Labs in the address's city first; labs elsewhere (a lab visit in another city) set apart.
  const away = (l: LabOffer) => Boolean(place.city && labs.data?.inCity) && !labs.data!.inCity!.has(l.code)
  const localLabs = sortedLabs.filter((l) => !away(l))
  const otherLabs = sortedLabs.filter(away)
  const [showOther, setShowOther] = useState(false)
  const lab = labs.data?.all.find((l) => l.code === labCode) ?? null
  const otherOpen = showOther || !localLabs.length || (lab !== null && away(lab))

  /* ---------------------------------------------------------------- method & coverage */
  const features = config.data?.features ?? {}
  const visitDiscountRule = config.data?.rules.labVisitDiscount ?? 0
  const homeFeeRule = config.data?.rules.homeCollectionFee ?? 0
  const onlinePayments = config.data?.onlinePayments ?? true
  const labOnlyTests = (tests.data ?? []).filter((t) => !t.homeCollection)
  const homeBlocked = labOnlyTests.length
    ? `${labOnlyTests.map((t) => t.name).join(', ')} ${labOnlyTests.length === 1 ? 'needs' : 'need'} a lab visit`
    : lab && !lab.homeCollection
      ? `${lab.name} doesn’t collect at home`
      : features['diagnostics.home_collection'] === false
        ? 'Home collection is paused right now'
        : null
  const method: CollectionMethod = homeBlocked ? 'lab_visit' : methodPick
  const home = method === 'home_collection'
  const labServesAddress = !home || !lab || !address || !labs.data || labs.loading ? true : labs.data.home.has(lab.code)
  // A lab visit is easy to pick by mistake: say plainly that nobody comes, and offer home collection when this lab collects at the address.
  const homePossible = !home && !homeBlocked && Boolean(pin && lab && labs.data?.home.has(lab.code))
  const switchToHome = () => write({ m: null, pay: null, addr: address?.id ?? defaultAddress?.id ?? null })
  const visitNotice =
    !home && lab ? (
      <div className="mb-5 flex flex-wrap items-start gap-x-3 gap-y-2.5 rounded-tile bg-brand-50 p-4 text-brand-800" role="status">
        <Building2 className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-body-sm font-bold">You’ll visit {lab.name}</p>
          <p className="text-body-sm">
            {lab.locality ? `${lab.locality}. ` : ''}Nobody comes to your home for a lab visit.{homePossible ? ' This lab can collect at your address instead.' : ''}
          </p>
        </div>
        {homePossible ? (
          <Button size="sm" variant="secondary" onClick={switchToHome}>
            <Home />
            Switch to home collection
          </Button>
        ) : null}
      </div>
    ) : null
  const onAddress = useCallback((a: AddressView) => write({ addr: a.id }), [write])
  const onMembers = useCallback((ids: number[]) => write({ who: ids.slice(0, MAX_PEOPLE).join(',') || null }), [write])

  /* ---------------------------------------------------------------- slots */
  const days = useMemo(() => istDays(Math.min(DAYS, config.data?.rules.bookingHorizonDays ?? DAYS)), [config.data])
  const loadSlots = useCallback(() => (labCode ? Promise.all(days.map((d) => labSlots(labCode, d).catch(() => null))) : Promise.resolve([])), [labCode, days])
  const slots = useResource(loadSlots, `${labCode}|${days[0]}|${urlStep === 3}`)
  const freeOn = (i: number) => slots.data?.[i]?.windows.filter((w) => w.available).length ?? 0
  // Until a day is picked: the first one with a free window.
  const firstFree = slots.data && !slots.loading ? (days.find((_, k) => freeOn(k) > 0) ?? null) : null
  const date = datePick && days.includes(datePick) ? datePick : firstFree
  const dayIdx = date ? days.indexOf(date) : -1
  const day = dayIdx >= 0 ? (slots.data?.[dayIdx] ?? null) : null
  const picked = winTime ? (day?.windows.find((w) => w.time === winTime) ?? null) : null
  const win: LabWindow | null = picked?.available ? picked : null
  const pickWindow = (w: LabWindow) => write({ date, win: w.time })

  /* ---------------------------------------------------------------- bill (the server's arithmetic) */
  const people = Math.max(1, memberIds.length)
  const perPerson = lab ? num(lab.price) : (tests.data ?? []).reduce((s, t) => s + startsFrom(t), 0)
  const subtotal = perPerson * people
  const visitDiscount = home ? 0 : Math.min(visitDiscountRule, subtotal)
  const pct = rate.data ?? 0
  const memberSaving = pct ? Math.round(((subtotal - visitDiscount) * pct) / 100) : 0
  const homeFee = home ? homeFeeRule : 0
  const estimate = Math.max(0, subtotal - visitDiscount - memberSaving + homeFee)
  const cashAllowed = home && features['payments.cash'] !== false
  // Online payment off (no gateway): cash where it's allowed, else nothing to pay with.
  const pay: Pay = cashAllowed && (payPick === 'cash' || !onlinePayments) ? 'cash' : 'online'
  const cannotPay = pay === 'online' && !onlinePayments
  const noPayText = home ? 'Online payment isn’t available right now and cash is turned off. Please try again later.' : 'Lab visits are paid online when you book, and online payment isn’t available right now. Choose home collection, or try again later.'

  /* ---------------------------------------------------------------- steps */
  const valid = [
    codes.length > 0 && Boolean(tests.data),
    Boolean(lab),
    home ? Boolean(address) && !labs.loading && labServesAddress && !homeBlocked : true,
    Boolean(win && date),
    memberIds.length > 0,
    !cannotPay,
  ]
  // A refreshed or shared link can't skip ahead of what's chosen: once everything has loaded, go back to the first open step.
  const settled = Boolean(tests.data && config.data && addresses.data && labs.data && !labs.loading && (!labCode || (slots.data && !slots.loading)))
  const firstOpen = valid.slice(0, 5).findIndex((v) => !v)
  const step = settled && firstOpen !== -1 && urlStep > firstOpen ? firstOpen : urlStep
  useEffect(() => {
    if (step !== urlStep) write({ step })
  }, [step, urlStep, write])

  /** To step i; forward only when every step before it is complete (`chosen`: the step just chosen on this click). Each step is a history entry. */
  const go = (i: number, chosen = false) => {
    if (i > step && !valid.slice(0, chosen ? i - 1 : i).every(Boolean)) return
    if (i === step) return
    write({ step: i }, i > step)
    setPayError(null)
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const choiceKey = JSON.stringify([codes, labCode, method, address?.id, date, win?.time, memberIds, pay])
  /** The server's total for a held booking that differs from this page's estimate (shown, and paid only on the next tap). */
  const [repriced, setRepriced] = useState<{ key: string; total: number } | null>(null)
  const total = repriced?.key === choiceKey ? repriced.total : estimate

  /** Lets go of an unpaid hold (it takes a place in the window until it lapses). */
  const release = async (h: Held | null) => {
    writeHeld(null)
    forgetBookingKey()
    if (h) await cancelLabBooking(h.code).catch(() => undefined)
  }

  async function submit() {
    if (submitting.current || !lab || !win || !date || cannotPay) return
    submitting.current = true
    setBusy(true)
    setPayError(null)
    try {
      // A booking held for an earlier attempt with other choices is let go first.
      let held = readHeld()
      if (held && held.key !== choiceKey) {
        await release(held)
        held = null
      }
      let booking: LabBooking | null = held ? await getLabBooking(held.code).catch(() => null) : null
      if (booking && !booking.paymentRequired) {
        // Lapsed or already settled: start again.
        writeHeld(null)
        if (booking.status !== 'scheduled') forgetBookingKey()
        held = null
        booking = booking.status === 'scheduled' ? booking : null
      }
      if (!booking) {
        const body = { testCodes: codes, labCode: lab.code, method, date, window: win.time, ...(home && address ? { addressId: address.id } : {}), memberIds, paymentType: pay }
        booking = await bookLabTests(body, bookingKey(choiceKey))
        // The key's earlier booking was let go (a released or lapsed hold): book afresh.
        if (booking.status === 'cancelled' || (booking.status === 'pending_payment' && !booking.paymentRequired)) {
          forgetBookingKey()
          booking = await bookLabTests(body, bookingKey(choiceKey))
        }
        if (pay === 'online' && booking.paymentRequired) {
          held = { key: choiceKey, code: booking.code, idempotencyKey: newIdempotencyKey() }
          writeHeld(held)
          // The server's bill is what's charged: if it differs from the estimate, show it and pay on the next tap.
          const charged = num(booking.bill.total)
          if (Math.abs(charged - estimate) >= 0.01) {
            setRepriced({ key: choiceKey, total: charged })
            setPayError(`The total for this booking is ${rupees(charged)} (today’s price from the lab). Your slot is held: tap Pay to confirm it.`)
            return
          }
        }
      }
      if (pay === 'online' && booking.paymentRequired && held) {
        let r
        try {
          r = await payFor(booking.code, held.idempotencyKey)
        } catch (e) {
          if (e instanceof ApiError && e.status === 503) {
            // No gateway: don't keep a place in the window for 15 minutes.
            await release(held)
            setPayError(cashAllowed ? 'Online payment isn’t available right now. Pay at collection instead, or try again later.' : noPayText)
            return
          }
          setPayError(errorText(e))
          return
        }
        if (r.status === 'cancelled') return setPayError('Payment cancelled. Nothing was charged.')
        if (r.status === 'failed') return setPayError(r.reason)
        if (r.status === 'refunded') {
          writeHeld(null)
          return setPayError(r.reason)
        }
        writeHeld(null)
        if (r.status === 'pending') toast.info('Your bank hasn’t confirmed the payment yet. The booking confirms itself once it does.')
      }
      useLabCart.getState().clear()
      clearDraft()
      forgetBookingKey()
      router.push(`/my/lab-tests/bookings/${encodeURIComponent(booking.code)}?booked=1`)
    } catch (e) {
      const text = errorText(e)
      setPayError(text)
      if (e instanceof ApiError && (e.fields.window || /window/i.test(text))) {
        write({ win: null })
        slots.reload()
      }
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  const switchToCash = () => {
    setPay('cash')
    setPayError(null)
  }

  /* ---------------------------------------------------------------- render */
  if (!codes.length)
    return (
      <div className="space-y-5">
        <LabsTabs />
        <PageHeader title="Book lab tests" back={{ href: '/my/lab-tests/search', label: 'Search tests' }} />
        <EmptyState icon={<FlaskConical />} title="Choose a test first" body="Search for the tests you need and add them to your booking." action={<Button asChild className="shadow-cta"><Link href="/my/lab-tests/search">Search tests</Link></Button>} />
      </div>
    )
  if (tests.error)
    return (
      <div>
        <LabsTabs />
        <PageHeader title="Book lab tests" back={{ href: '/my/lab-tests/search', label: 'Search tests' }} />
        <ErrorState message={tests.error} onRetry={tests.reload} />
      </div>
    )

  const summaryRows: SummaryRow[] = [
    { label: `Tests${people > 1 ? ` (${rupees(perPerson)} × ${people} people)` : ''}`, value: rupees(subtotal) },
    ...(home ? [{ label: 'Home collection', value: homeFee ? rupees(homeFee) : 'Free', tone: homeFee ? undefined : ('saving' as const) }] : visitDiscount ? [{ label: 'Lab visit discount', value: `−${rupees(visitDiscount)}`, tone: 'saving' as const }] : []),
    ...(memberSaving ? [{ label: `KDC+ Plus savings (${pct}%)`, value: `−${rupees(memberSaving)}`, tone: 'saving' as const }] : []),
  ]
  const labTile = (l: LabOffer) => {
    const collects = labs.data?.home.has(l.code) ?? false
    return (
    <Tile
      key={l.code}
      selected={l.code === labCode}
      onClick={() => {
        if (l.code !== labCode) setLabCode(l.code)
        go(2, true)
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-body font-bold text-ink-900">{l.name}</p>
          <p className="text-caption text-ink-500">{[l.locality, l.city, l.distanceKm !== null ? `${num(l.distanceKm).toFixed(1)} km` : null].filter(Boolean).join(', ')}</p>
        </div>
        <Price amount={num(l.price)} pct={pct} size="font-display text-title-sm font-extrabold" className="justify-end text-right" />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {l.nabl ? <Badge tone="brand"><ShieldCheck className="size-3" />NABL</Badge> : null}
        <Badge tone="ink">
          <Star className="size-3 fill-current text-caution-500" />
          {num(l.rating) > 0 ? `${num(l.rating).toFixed(1)}${l.reviews ? ` (${l.reviews.toLocaleString('en-IN')})` : ''}` : 'New'}
        </Badge>
        <Badge tone="ink">Report in {reportTime(l.reportHours)}</Badge>
        {l.homeCollection ? (
          pin && !collects ? <Badge tone="caution">Lab visit only at {pin}</Badge> : <Badge tone="vital"><Home className="size-3" />Home collection</Badge>
        ) : (
          <Badge tone="ink">Lab visit only</Badge>
        )}
      </div>
      {l.code === labCode ? <p className="mt-2 flex items-center gap-1 text-caption font-semibold text-brand-700"><Check className="size-3.5" />Selected</p> : null}
    </Tile>
    )
  }
  const cta =
    step < 5 ? (
      <Button size="lg" className="w-full shadow-cta" disabled={!valid[step]} onClick={() => go(step + 1)}>
        Continue
      </Button>
    ) : (
      <Button size="lg" className="w-full shadow-cta" disabled={busy || !valid.every(Boolean)} onClick={() => void submit()} aria-busy={busy}>
        {busy ? <Loader2 className="animate-spin" /> : null}
        {busy ? 'Booking…' : pay === 'cash' ? 'Confirm booking' : `Pay ${rupees(total)}`}
      </Button>
    )

  return (
    <div ref={topRef} className="scroll-mt-20">
      <LabsTabs />
      <PageHeader title="Book lab tests" subtitle={tests.data ? tests.data.map((t) => t.shortName || t.name).join(', ') : ' '} back={{ href: '/my/lab-tests/search', label: 'Search tests' }} />
      <Stepper steps={STEPS} current={step} />
      <FlowLayout
        summary={
          <SummaryCard
            lead={
              <ul className="space-y-1.5 text-body-sm">
                {(tests.data ?? []).map((t) => (
                  <li key={t.code} className="flex items-start gap-2 text-ink-700">
                    <FlaskConical className="mt-0.5 size-3.5 shrink-0 text-brand-600" aria-hidden />
                    {t.name}
                  </li>
                ))}
                {lab ? <SummaryFact icon={Building2}>{lab.name}</SummaryFact> : null}
                {step >= 2 ? <SummaryFact icon={home ? Home : MapPin}>{home ? (address ? `Home collection · ${address.pincode}` : 'Home collection') : 'Lab visit'}</SummaryFact> : null}
                {win && date ? <SummaryFact icon={CalendarDays}>{`${dayParts(date).long} · ${windowText(win.time)}`}</SummaryFact> : null}
              </ul>
            }
            rows={summaryRows}
            total={total}
            totalLabel={step === 5 && pay === 'cash' ? 'Pay at collection' : 'To pay'}
            action={
              <div className="space-y-2">
                {cta}
                {step > 0 ? (
                  <Button variant="ghost" className="w-full" onClick={() => go(step - 1)} disabled={busy}>
                    Back
                  </Button>
                ) : null}
              </div>
            }
            note="The lab confirms the final amount when you book."
          />
        }
      >
        {step === 0 ? (
          <Section title="Your tests" description="Book several tests together for one collection." action={<Button asChild variant="secondary" size="sm"><Link href="/my/lab-tests/search"><Plus />Add more tests</Link></Button>}>
            {!tests.data ? (
              <div className="space-y-3">{codes.map((c) => <div key={c} className="h-16 animate-pulse rounded-tile bg-ink-50" />)}</div>
            ) : (
              <ul className="divide-y divide-ink-100">
                {tests.data.map((t) => (
                  <li key={t.code} className="flex items-center gap-3 py-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-brand-50 text-brand-600" aria-hidden>
                      <FlaskConical className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink-900">{t.name}</p>
                      <p className="text-caption text-ink-500">
                        {paramsText(t.parameters)} · {needsFasting(t) ? `${t.fasting} fasting` : 'No fasting'} · Report in {reportTime(t.reportHours)}
                        {t.homeCollection ? '' : ' · Lab visit only'}
                      </p>
                      <p className="tnum mt-0.5 text-body-sm font-semibold text-ink-900 sm:hidden">from {rupees(startsFrom(t))}</p>
                    </div>
                    <span className="tnum hidden text-body-sm font-semibold text-ink-900 sm:inline">from {rupees(startsFrom(t))}</span>
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${t.name}`} onClick={() => removeTest(t.code)}>
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        ) : null}

        {step === 1 ? (
          <Section
            title="Choose a lab"
            description={`Labs ${localLabs.length && place.city && labs.data?.inCity ? `in ${place.city} ` : ''}offering ${codes.length > 1 ? 'all these tests' : 'this test'}.${pin ? ` Home collection shown for ${pin}.` : ''}`}
            action={
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sort labs">
                {(
                  [
                    ['price', 'Lowest price'],
                    ['nearest', 'Nearest'],
                    ['rating', 'Highest rated'],
                    ['report', 'Fastest report'],
                  ] as const
                ).map(([id, label]) => {
                  const off = id === 'nearest' && !place.at
                  return (
                    <button key={id} type="button" aria-pressed={sort === id} disabled={off} title={off ? 'Add your address’s location to sort by distance' : undefined} onClick={() => setSort(id)} className={cn('h-8 rounded-full px-3 text-caption font-semibold ring-1 ring-inset disabled:cursor-not-allowed disabled:opacity-50', sort === id ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')}>
                      {label}
                    </button>
                  )
                })}
              </div>
            }
          >
            {labs.error ? (
              <ErrorState message={labs.error} onRetry={labs.reload} />
            ) : !labs.data ? (
              <div className="grid gap-3 md:grid-cols-2">{[0, 1].map((i) => <div key={i} className="h-[150px] animate-pulse rounded-tile bg-ink-50" />)}</div>
            ) : sortedLabs.length ? (
              <>
              {!localLabs.length && place.city ? (
                <div className="mb-3 flex items-start gap-2.5 rounded-tile bg-caution-50 p-4 text-caution-700" role="status">
                  <Building2 className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <div>
                    <p className="text-body-sm font-bold">No partner lab in {place.city} offers {codes.length > 1 ? 'all these tests' : 'this test'} yet</p>
                    <p className="text-body-sm">The labs below are in other cities, so only a lab visit there is possible. Change the address if the test is for someone elsewhere.</p>
                  </div>
                </div>
              ) : null}
              {localLabs.length ? (
                <div className="grid gap-3 md:grid-cols-2" role="group" aria-label="Lab">
                  {localLabs.map(labTile)}
                </div>
              ) : null}
              {otherLabs.length ? (
                <div className={localLabs.length ? 'mt-4' : undefined}>
                  {localLabs.length ? (
                    <button type="button" aria-expanded={otherOpen} onClick={() => setShowOther((v) => !v)} className="flex w-full items-center justify-between gap-3 rounded-tile bg-white px-4 py-3 text-left shadow-tile ring-1 ring-ink-100 ring-inset transition-colors hover:bg-ink-50/50 focus-visible:outline-2 focus-visible:outline-brand-600">
                      <span className="min-w-0">
                        <span className="block text-body-sm font-bold text-ink-900">Labs in other cities ({otherLabs.length})</span>
                        <span className="block text-caption text-ink-500">Lab visit only{place.city ? `, not near ${place.city}` : ''}</span>
                      </span>
                      {otherOpen ? <ChevronDown className="size-4 shrink-0 text-ink-300" aria-hidden /> : <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden />}
                    </button>
                  ) : null}
                  {otherOpen ? (
                    <div className={cn('grid gap-3 md:grid-cols-2', localLabs.length && 'mt-3')} role="group" aria-label="Labs in other cities">
                      {otherLabs.map(labTile)}
                    </div>
                  ) : null}
                </div>
              ) : null}
              </>
            ) : (
              <EmptyState icon={<Building2 />} title="No partner lab offers this yet" body={codes.length > 1 ? 'No single lab offers all these tests. Try booking them separately.' : 'No partner lab offers this test yet.'} action={<Button asChild variant="secondary"><Link href="/my/lab-tests/search">Change tests</Link></Button>} />
            )}
            <p className="mt-4 flex items-start gap-2 rounded-tile bg-brand-50 p-3 text-caption text-brand-800">
              <ShieldCheck className="mt-px size-4 shrink-0" aria-hidden />
              All KDC+ partner labs are NABL accredited. Samples are processed under national quality standards and reviewed by a registered pathologist.
            </p>
          </Section>
        ) : null}

        {step === 2 ? (
          <>
            <Section title="Collection method" description={lab?.name}>
              <div className="grid gap-3 md:grid-cols-2" role="radiogroup" aria-label="Collection method">
                <MethodTile
                  on={home}
                  disabled={homeBlocked}
                  onClick={() => setMethod('home_collection')}
                  icon={Home}
                  title="Home collection"
                  blurb="A trained phlebotomist visits your address and collects the sample."
                  points={['No travel, no waiting', 'Early-morning slots from 6:30 AM', 'Sealed, barcoded sample tubes']}
                  price={homeFeeRule ? `${rupees(homeFeeRule)} collection fee` : 'Free'}
                  tag="Recommended"
                />
                <MethodTile
                  on={!home}
                  onClick={() => setMethod('lab_visit')}
                  icon={Building2}
                  title="Visit the lab"
                  blurb="Walk in to the partner lab at a time that suits you."
                  points={['Report may be ready sooner', lab?.locality ? `${lab.name.split('—')[0].trim()}, ${lab.locality}` : 'At the partner lab', 'Pay online when you book']}
                  price={visitDiscountRule ? `Save ${rupees(visitDiscountRule)}` : 'Walk in'}
                />
              </div>
            </Section>
            {home && !homeBlocked ? (
              <Section title="Collection address" description="Where should the technician come?">
                <ReturnHere>
                  <AddressPicker value={address?.id ?? null} onChange={onAddress} />
                </ReturnHere>
                {address && !labServesAddress ? (
                  <div className="mt-4 flex flex-wrap items-center gap-3 rounded-tile bg-caution-50 p-3 text-body-sm text-caution-700" role="alert">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden />
                    <span className="flex-1">{lab?.name} doesn’t collect at home in {address.pincode}. Choose another address, another lab, or visit the lab.</span>
                    <Button size="sm" variant="secondary" onClick={() => go(1)}>
                      Choose another lab
                    </Button>
                  </div>
                ) : null}
              </Section>
            ) : null}
          </>
        ) : null}

        {step === 3 ? (
          <Section title="Pick a slot" description={home ? 'Home collection · one-hour windows' : 'Lab visit · one-hour windows'}>
            {visitNotice}
            {(tests.data ?? []).some(needsFasting) ? (
              <div className="mb-5 flex items-start gap-2.5 rounded-tile bg-caution-50 p-4 text-caution-700">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <div>
                  <p className="text-body-sm font-bold">This test needs {(tests.data ?? []).find(needsFasting)?.fasting} of fasting</p>
                  <p className="text-body-sm">Early-morning slots are recommended so you can fast overnight.</p>
                </div>
              </div>
            ) : null}
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7" role="radiogroup" aria-label="Date">
              {days.map((d, i) => {
                const p = dayParts(d)
                const free = freeOn(i)
                const off = Boolean(slots.data) && !slots.loading && free === 0
                const on = d === date
                return (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={off}
                    onClick={() => setDate(d)}
                    className={cn('flex flex-col items-center rounded-tile px-2 py-2.5 ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-45', on ? 'bg-brand-600 text-white shadow-cta ring-brand-600' : 'bg-white text-ink-800 ring-ink-100 hover:bg-brand-50/50')}
                  >
                    <span className={cn('text-micro font-semibold uppercase', on ? 'text-white/80' : 'text-ink-400')}>{i === 0 ? 'Today' : p.dow}</span>
                    <span className="font-display text-title-sm font-extrabold">{p.day}</span>
                    <span className={cn('text-micro', on ? 'text-white/80' : off ? 'text-ink-400' : 'text-vital-700')}>{slots.loading || !slots.data ? '…' : off ? dayClosedText(slots.data[i]) : `${free} ${free === 1 ? 'slot' : 'slots'}`}</span>
                  </button>
                )
              })}
            </div>
            <div className="mt-6 min-h-[140px] space-y-5">
              {slots.loading || !slots.data ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-11 animate-pulse rounded-full bg-ink-50" />)}</div>
              ) : !day ? (
                <p className="text-body-sm text-ink-500">{slots.data.some(Boolean) ? 'No collection slots left on these days. Try another lab.' : 'We couldn’t load the slots. Please try again.'}</p>
              ) : day.blackout ? (
                <p className="text-body-sm text-ink-500">The lab is closed on this day ({day.blackout}). Try another day.</p>
              ) : (
                (['Morning', 'Afternoon'] as const).map((period) => {
                  const ws = day.windows.filter((w) => w.period === period)
                  if (!ws.length) return null
                  return (
                    <div key={period}>
                      <p className="mb-2 text-micro font-semibold tracking-wide text-ink-400 uppercase">{period}</p>
                      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:grid-cols-3" role="radiogroup" aria-label={`${period} windows`}>
                        {ws.map((w) => {
                          const on = win?.startsAt === w.startsAt
                          return (
                            <button
                              key={w.time}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              disabled={!w.available}
                              onClick={() => pickWindow(w)}
                              className={cn('flex h-11 items-center justify-center gap-2 rounded-full px-3 text-body-sm font-semibold ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:bg-ink-50 disabled:text-ink-300 disabled:ring-ink-50', on ? 'bg-brand-600 text-white shadow-cta ring-brand-600' : 'bg-white text-ink-800 ring-ink-100 hover:ring-brand-300')}
                            >
                              <span className="tnum">{windowText(w.time)}</span>
                              {!w.available && w.closed ? <span className="text-micro font-medium">· {CLOSED_TEXT[w.closed]}</span> : w.remaining <= 2 ? <span className={cn('text-micro font-medium', on ? 'text-white/80' : 'text-caution-700')}>· {w.remaining} left</span> : null}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </Section>
        ) : null}

        {step === 4 ? (
          <Section title="Who is this for?" description={`Choose everyone to be tested in this collection (up to ${MAX_PEOPLE}). Each person gets their own report.`}>
            <ReturnHere>
              <MemberPicker multiple value={memberIds} onChange={onMembers} />
            </ReturnHere>
            {memberIds.length > 1 ? (
              <p className="mt-4 text-body-sm text-ink-600">
                {memberIds.length} people × {rupees(perPerson)} = <span className="font-semibold text-ink-900">{rupees(subtotal)}</span>
              </p>
            ) : null}
          </Section>
        ) : null}

        {step === 5 ? (
          <>
            <Section title="Review your booking">
              {visitNotice}
              <dl className="grid gap-x-6 gap-y-3 text-body-sm sm:grid-cols-2">
                <ReviewItem label="Tests" value={(tests.data ?? []).map((t) => t.name).join(', ')} onEdit={() => go(0)} />
                <ReviewItem label="Lab" value={lab?.name ?? '—'} onEdit={() => go(1)} />
                <ReviewItem label="Collection" value={home ? `Home collection · ${address ? addressText(address) : ''}` : `Lab visit · ${[lab?.name, lab?.locality].filter(Boolean).join(', ')}`} onEdit={() => go(2)} />
                <ReviewItem label="Slot" value={win && date ? `${dayParts(date).long}, ${windowText(win.time)}` : '—'} onEdit={() => go(3)} />
                <ReviewItem label="People" value={`${people} ${people === 1 ? 'person' : 'people'}`} onEdit={() => go(4)} />
              </dl>
            </Section>
            <Section title="Payment" description="Choose how you’d like to pay.">
              <div className="grid gap-3 md:grid-cols-2" role="radiogroup" aria-label="Payment">
                <PayTile on={pay === 'online' && onlinePayments} disabled={!onlinePayments} onClick={() => { setPay('online'); setPayError(null) }} icon={CreditCard} title="Pay online" body={onlinePayments ? 'UPI, cards, net banking or wallets, through Cashfree.' : 'Online payment isn’t available right now.'} />
                <PayTile
                  on={pay === 'cash'}
                  disabled={!cashAllowed}
                  onClick={() => { setPay('cash'); setPayError(null) }}
                  icon={Banknote}
                  title="Pay at collection"
                  body={cashAllowed ? 'Pay the technician in cash or by UPI QR when they collect the sample.' : home ? 'Cash payment is not available right now.' : 'Lab visits are paid online when you book.'}
                />
              </div>
              {payError ? (
                <div className="mt-4 rounded-tile bg-critical-50 p-4 text-body-sm text-critical-700" role="alert">
                  <p className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {payError}
                  </p>
                  {pay === 'online' && cashAllowed ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="secondary" onClick={switchToCash}>
                        <Banknote />
                        Pay at collection instead
                      </Button>
                      <span className="text-caption text-critical-700/80">Nothing has been charged.</span>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {cannotPay ? (
                <p className="mt-4 flex items-start gap-2 rounded-tile bg-caution-50 p-3 text-body-sm text-caution-700" role="status">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {noPayText}
                </p>
              ) : null}
              <p className="mt-4 text-caption text-ink-400">{home ? 'Free cancellation until the technician sets off. Read the collection code to the technician when they arrive.' : 'Free cancellation until your visit. Show your booking ID at the lab desk.'}</p>
            </Section>
          </>
        ) : null}

      </FlowLayout>
    </div>
  )
}

function SummaryFact({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-ink-600">
      <Icon className="mt-0.5 size-3.5 shrink-0 text-ink-400" aria-hidden />
      <span>{children}</span>
    </li>
  )
}

function MethodTile({ on, disabled, onClick, icon: Icon, title, blurb, points, price, tag }: { on: boolean; disabled?: string | null; onClick: () => void; icon: React.ComponentType<{ className?: string }>; title: string; blurb: string; points: string[]; price: string; tag?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={Boolean(disabled)}
      onClick={onClick}
      className={cn('relative flex flex-col overflow-hidden rounded-tile bg-white p-5 text-left shadow-tile ring-inset transition-all hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-brand-600 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none', on ? 'ring-2 ring-brand-600' : 'ring-1 ring-ink-100')}
    >
      {tag && !disabled ? <span className="absolute top-0 right-0 rounded-bl-[12px] bg-brand-600 px-2.5 py-1 text-micro font-bold tracking-wide text-white uppercase">{tag}</span> : null}
      <span className={cn('grid size-11 place-items-center rounded-tile', on ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-600')}>
        <Icon className="size-5" />
      </span>
      <span className="mt-3 font-display text-body font-bold text-ink-900">{title}</span>
      <span className="mt-1 text-body-sm text-ink-500">{blurb}</span>
      <span className="mt-3 space-y-1.5">
        {points.map((p) => (
          <span key={p} className="flex gap-2 text-body-sm text-ink-600">
            <Check className="mt-0.5 size-3.5 shrink-0 text-vital-600" aria-hidden />
            {p}
          </span>
        ))}
      </span>
      <span className="mt-4 border-t border-ink-100 pt-3 text-body-sm font-bold text-vital-700">{disabled ?? price}</span>
    </button>
  )
}

function PayTile({ on, disabled, onClick, icon: Icon, title, body }: { on: boolean; disabled?: boolean; onClick: () => void; icon: React.ComponentType<{ className?: string }>; title: string; body: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} onClick={onClick} className={cn('flex items-start gap-3 rounded-tile bg-white p-4 text-left ring-inset transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-55', on ? 'bg-brand-50/50 ring-2 ring-brand-600' : 'ring-1 ring-ink-100 hover:bg-ink-50/50')}>
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-tile', on ? 'bg-brand-600 text-white' : 'bg-ink-50 text-ink-500')}>
        <Icon className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold text-ink-900">{title}</span>
        <span className="block text-caption text-ink-500">{body}</span>
      </span>
    </button>
  )
}

function ReviewItem({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  return (
    <div className="rounded-tile bg-ink-50/60 p-3">
      <div className="flex items-center justify-between">
        <dt className="text-micro font-semibold tracking-wide text-ink-400 uppercase">{label}</dt>
        <button type="button" onClick={onEdit} className="text-caption font-semibold text-brand-700 hover:underline">
          Change
        </button>
      </div>
      <dd className="mt-1 font-medium text-ink-900">{value}</dd>
    </div>
  )
}

/**
 * The shared pickers' "+ Add an address / family member" links go to the profile page; this sends
 * the patient back to this exact step afterwards (?next=, the flow's URL with every choice in it).
 */
function ReturnHere({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const ref = useRef<HTMLDivElement>(null)
  const withNext = (href: string) => {
    const u = new URL(href, window.location.origin)
    u.searchParams.set('next', `${window.location.pathname}${window.location.search}`)
    return `${u.pathname}${u.search}`
  }
  // Keep the real href right too (hover, open in a new tab).
  useEffect(() => {
    for (const a of ref.current?.querySelectorAll<HTMLAnchorElement>('a[href^="/my/profile?add="]') ?? []) a.href = withNext(a.getAttribute('href')!.replace(/&next=.*$/, ''))
  })
  return (
    <div
      ref={ref}
      onClickCapture={(e) => {
        const a = (e.target as HTMLElement).closest('a')
        const href = a?.getAttribute('href')
        if (!a || !href?.startsWith('/my/profile?add=') || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        router.push(withNext(href.replace(/&next=.*$/, '')))
      }}
    >
      {children}
    </div>
  )
}
