'use client'
/**
 * KDC+ Plus (the app's membership.tsx): the offer and plan comparison, checkout (a payment
 * hold paid through payFor), success, the member's own view (savings, validity, the renewal
 * reminder, ending it), savings history, and the ended state with renew. `?view=plans` shows the plans
 * to a member too.
 */
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useRef, useState } from 'react'
import { AlertCircle, CalendarClock, Check, ChevronRight, Clock, FlaskConical, Info, Loader2, Pill, RefreshCw, ShieldCheck, Sparkles, Stethoscope, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'
import { newIdempotencyKey, paidLater, payFor } from '../checkout'
import { BENEFITS, endMembership, getMembership, getPlans, holdMembership, setAutoRenew, type BenefitArea, type MembershipView, type PlanView } from '@/services/portal/patient-account'
import { Badge, CardSkeleton, EmptyState, PageHeader, PageHero, Section, StatTile, SummaryCard, rupees } from '../ui/premium'
import { codeHref } from '../common'

const AREA_ICON: Record<BenefitArea, React.ComponentType<{ className?: string }>> = { consultations: Stethoscope, pharmacy: Pill, diagnostics: FlaskConical }
const addMonths = (months: number) => {
  const d = new Date()
  d.setMonth(d.getMonth() + months)
  return d.toISOString()
}
const fetchAll = () => Promise.all([getMembership(), getPlans()])
type Caps = Record<BenefitArea, number>
/** What checkout actually takes off in `area` on plan `p`: the plan's own % for the area (the API's `discounts`, else discountPct) held to the area's cap. */
const rateOf = (p: PlanView & { discounts?: Partial<Caps> }, area: BenefitArea, caps: Caps) => Math.min(p.discounts?.[area] ?? p.discountPct, caps[area] ?? 0)
const ratesOf = (p: PlanView, caps: Caps) => Object.fromEntries(BENEFITS.map((b) => [b.area, rateOf(p, b.area, caps)])) as Caps
/** "24% off consultations, 48% off medicines and 25% off lab tests", or one figure when the three are the same. */
const AREA_WORD: Record<BenefitArea, string> = { consultations: 'consultations', pharmacy: 'medicines', diagnostics: 'lab tests' }
const ratesText = (r: Caps) => {
  const vals = BENEFITS.map((b) => r[b.area])
  if (vals.every((v) => v === vals[0])) return `${vals[0]}% off consultations, medicines and lab tests`
  const parts = BENEFITS.map((b) => `${r[b.area]}% off ${AREA_WORD[b.area]}`)
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}
const rateSum = (r: Caps) => BENEFITS.reduce((s, b) => s + r[b.area], 0)

type Outcome = { kind: 'failed' | 'refunded' | 'pending' | 'unavailable'; text: string } | null

export function MembershipScreen() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const view = params.get('view')
  const res = useResource(fetchAll)
  const [justPaid, setJustPaid] = useState(false)

  if (res.error) return <EmptyState icon={<Sparkles />} title="Couldn’t load KDC+ Plus" body={res.error} action={<Button onClick={res.reload}>Try again</Button>} />
  if (!res.data) {
    return (
      <div className="space-y-5">
        <div className="h-64 animate-pulse rounded-card bg-white shadow-tile" />
        <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <CardSkeleton key={i} rows={3} />)}</div>
      </div>
    )
  }
  const [m, { plans, caps }] = res.data

  if (justPaid && m.status === 'active') return <Success m={m} onView={() => setJustPaid(false)} />
  if (m.status === 'active' && view !== 'plans') return <Manage m={m} plans={plans} reload={res.reload} />
  if ((m.status === 'expired' || m.status === 'cancelled') && view !== 'plans') return <Ended m={m} plans={plans} onPlans={() => router.push(`${pathname}?view=plans`)} onPaid={() => { setJustPaid(true); res.reload() }} />
  return (
    <Offer
      m={m}
      plans={plans}
      caps={caps}
      onBack={m.status !== 'none' && m.status !== 'pending_payment' ? () => router.push(pathname) : undefined}
      onPaid={() => {
        setJustPaid(true)
        router.replace(pathname)
        res.reload()
      }}
    />
  )
}

/* ================================================================ paying */

/** Buys `plan` through the shared checkout; reports what happened in the app's words. */
function usePay(onPaid: () => void) {
  const [key] = useState(newIdempotencyKey)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>(null)
  const [hold, setHold] = useState<string | null>(null)
  // A second click before the first has rendered "busy" must not start another payment.
  const running = useRef(false)
  const pay = async (plan: PlanView) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setOutcome(null)
    try {
      const h = await holdMembership(plan.code)
      setHold(h.code)
      // One key per hold: a lapsed hold replaced by a new one is a new payment, not a reused key.
      const r = await payFor(h.code, `${key}:${h.code}`)
      if (r.status === 'paid') {
        toast.success('Your subscription is active')
        onPaid()
      } else if (r.status === 'cancelled') toast('Payment cancelled', { description: 'Nothing was charged. Pay when you’re ready.' })
      else if (r.status === 'failed') setOutcome({ kind: 'failed', text: r.reason })
      else if (r.status === 'refunded') setOutcome({ kind: 'refunded', text: r.reason })
      else setOutcome({ kind: 'pending', text: 'Waiting for your bank. If the money left your account, your subscription starts as soon as the bank confirms.' })
    } catch (e) {
      const text = errorText(e)
      setOutcome({ kind: /aren.t available|not available/i.test(text) ? 'unavailable' : 'failed', text })
    } finally {
      setBusy(false)
      running.current = false
    }
  }
  const checkAgain = async () => {
    if (!hold) return
    setBusy(true)
    const r = await paidLater(hold, `${key}:${hold}`)
    setBusy(false)
    if (r === 'paid') onPaid()
    else if (r === 'refunded') setOutcome({ kind: 'refunded', text: 'The payment was refunded. Your money usually arrives in 5–7 working days.' })
    else toast('Still waiting for your bank', { description: 'We’ll notify you when it’s confirmed.' })
  }
  return { busy, outcome, pay, checkAgain }
}

function PayOutcome({ outcome, busy, onRetry, onCheck }: { outcome: Outcome; busy: boolean; onRetry: () => void; onCheck: () => void }) {
  if (!outcome) return null
  const title = { failed: 'Payment didn’t go through', refunded: 'Payment refunded', pending: 'Waiting for your bank', unavailable: 'Online payments aren’t available' }[outcome.kind]
  const tone = outcome.kind === 'failed' ? 'bg-critical-50 text-critical-800 ring-critical-100' : outcome.kind === 'pending' ? 'bg-caution-50 text-caution-800 ring-caution-100' : 'bg-ink-50 text-ink-700 ring-ink-100'
  return (
    <div className={cn('mt-4 rounded-tile p-3 ring-1 ring-inset', tone)} role="alert">
      <p className="flex items-center gap-1.5 text-body-sm font-semibold">
        {outcome.kind === 'pending' ? <Clock className="size-4" /> : <AlertCircle className="size-4" />}
        {title}
      </p>
      <p className="mt-0.5 text-caption">{outcome.kind === 'unavailable' ? 'Please try again later, or buy KDC+ Plus in the KDC+ app.' : outcome.text}</p>
      {outcome.kind === 'failed' ? (
        <Button size="sm" className="mt-2" onClick={onRetry} disabled={busy}>Try again</Button>
      ) : outcome.kind === 'pending' ? (
        <Button size="sm" variant="secondary" className="mt-2" onClick={onCheck} disabled={busy}>Check again</Button>
      ) : null}
    </div>
  )
}

/* ================================================================ offer & checkout */

function Offer({ m, plans, caps, onBack, onPaid }: { m: MembershipView; plans: PlanView[]; caps: Caps; onBack?: () => void; onPaid: () => void }) {
  const pending = m.pendingPayment ?? (m.status === 'pending_payment' ? m : null)
  const [picked, setPicked] = useState(() => pending?.plan?.code ?? (plans.find((p) => p.isBest) ?? plans[0])?.code)
  const plan = plans.find((p) => p.code === picked) ?? plans[0]
  const { busy, outcome, pay, checkAgain } = usePay(onPaid)
  const member = m.status === 'active'
  if (!plan) return <EmptyState icon={<Sparkles />} title="KDC+ Plus isn’t on sale right now" body="Please check back soon." />
  const rates = new Map(plans.map((p) => [p.code, ratesOf(p, caps)]))
  const rateFor = (p: PlanView) => rates.get(p.code) ?? ratesOf(p, caps)
  const sums = plans.map((p) => rateSum(rateFor(p)))
  const best = Math.max(...sums)
  // Only a real difference earns "Highest discounts" (the caps can make every plan the same). It is about the
  // discount rates, not the price: an admin's tag (e.g. "Best value") on another plan doesn't contradict it.
  const bestDiffers = sums.some((s) => s < best)

  return (
    <div className="space-y-5">
      {onBack ? (
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-body-sm font-medium text-ink-500 hover:text-brand-700">
          ← Your subscription
        </button>
      ) : null}
      <PageHero
        tone="gold"
        eyebrow="KDC+ Plus"
        title={`Up to ${ratesText(rateFor(plan))}.`}
        subtitle="One subscription. The lower price is applied automatically at checkout — there is no code to remember and nothing to claim."
        aside={
          <div className="grid grid-cols-3 gap-2 sm:w-[22rem]">
            {BENEFITS.map((b) => {
              const Icon = AREA_ICON[b.area]
              return (
                <div key={b.area} className="rounded-tile bg-white/10 p-3 ring-1 ring-inset ring-white/15">
                  <Icon className="size-4 text-gold-200" />
                  <p className="tnum mt-2 font-display text-[22px] leading-none font-extrabold">{rateFor(plan)[b.area]}%</p>
                  <p className="mt-1 text-caption text-white/60">{b.label}</p>
                </div>
              )
            })}
          </div>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-5">
          <section aria-label="Choose a plan">
            <h2 className="mb-5 font-display text-title-sm font-bold text-ink-900">Choose your plan</h2>
            <div role="radiogroup" aria-label="Plans" className="grid gap-4 md:grid-cols-3">
              {plans.map((p) => {
                const on = p.code === plan.code
                return (
                  <button
                    key={p.code}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPicked(p.code)}
                    className={cn(
                      'relative flex flex-col rounded-card bg-white p-5 text-left shadow-tile transition-all duration-150 hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-brand-600',
                      on && 'shadow-card ring-2 ring-gold-500',
                     
                    )}
                  >
                    {p.tag ? <span className="absolute -top-2.5 left-5 rounded-full bg-ink-900 px-2.5 py-0.5 text-micro font-bold tracking-wide text-white uppercase">{p.tag}</span> : null}
                    <span className="flex items-center justify-between">
                      <span className="font-display text-body font-bold text-ink-900">{p.name}</span>
                      <span className={cn('grid size-5 place-items-center rounded-full', on ? 'bg-gold-500 text-white' : 'ring-[1.5px] ring-inset ring-ink-200')}>{on ? <Check className="size-3" strokeWidth={3} /> : null}</span>
                    </span>
                    <span className="tnum mt-3 font-display text-[28px] leading-none font-extrabold text-ink-900">{rupees(p.price)}</span>
                    <span className="tnum mt-1 text-caption text-ink-400">{rupees(p.perMonth)}/month · + GST</span>
                    <span className="mt-4 inline-flex w-fit items-center gap-1 rounded-full bg-gold-50 px-2.5 py-1 text-caption font-bold text-gold-700">
                      <Sparkles className="size-3" />
                      Up to {Math.max(...BENEFITS.map((b) => rateFor(p)[b.area]))}% off
                    </span>
                    <span className="mt-2 text-caption text-ink-500">{ratesText(rateFor(p))}</span>
                    {bestDiffers && rateSum(rateFor(p)) === best ? <span className="mt-2 text-caption text-vital-700">Highest discounts</span> : null}
                  </button>
                )
              })}
            </div>
          </section>
          <Section title="What’s included" padded={false}>
            <div className="overflow-x-auto">
            <table className="w-full text-body-sm">
              <caption className="sr-only">Discount by plan</caption>
              <thead>
                <tr className="border-y border-ink-50 text-caption text-ink-400">
                  <th scope="col" className="px-5 py-2 text-left font-medium sm:px-6">On</th>
                  {plans.map((p) => (
                    <th key={p.code} scope="col" className={cn('px-2 py-2 text-right font-medium sm:px-3', p.code === plan.code && 'text-gold-700')}>{p.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {BENEFITS.map((b) => {
                  const Icon = AREA_ICON[b.area]
                  return (
                    <tr key={b.area}>
                      <th scope="row" className="px-5 py-3 text-left font-normal sm:px-6">
                        <span className="flex items-start gap-3">
                          <span className="hidden size-9 shrink-0 place-items-center rounded-tile bg-gold-50 text-gold-700 sm:grid"><Icon className="size-4" /></span>
                          <span>
                            <span className="block font-semibold text-ink-900">{b.label}</span>
                            <span className="hidden text-caption text-ink-400 sm:block">{b.detail}</span>
                          </span>
                        </span>
                      </th>
                      {plans.map((p) => (
                        <td key={p.code} className={cn('tnum px-2 py-3 text-right font-bold sm:px-3', p.code === plan.code ? 'text-gold-700' : 'text-ink-700')}>{rateFor(p)[b.area]}%</td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </div>
          </Section>
          <p className="flex items-start gap-2.5 rounded-tile bg-white p-4 text-body-sm text-ink-500 shadow-tile">
            <Info className="mt-0.5 size-4 shrink-0 text-ink-400" />
            The subscription covers what KDC+ charges. It does not change doctor-set clinic fees for a visit arranged outside the app, and it cannot be combined with a promotional code on the same bill.
          </p>
        </div>
        <aside className="lg:sticky lg:top-20">
          <SummaryCard
            title="Confirm subscription"
            lead={
              <div className="flex items-center gap-3 rounded-tile bg-ink-900 p-3 text-white">
                <span className="grid size-9 place-items-center rounded-[10px] bg-gold-500"><Sparkles className="size-4" /></span>
                <span>
                  <span className="block text-body-sm font-bold">KDC+ Plus · {plan.name}</span>
                  <span className="block text-caption text-white/60">{ratesText(rateFor(plan))}</span>
                </span>
              </div>
            }
            rows={[
              { label: `Plus subscription · ${plan.name}`, value: rupees(plan.price) },
              { label: `GST (${plan.gstPct}%)`, value: rupees(plan.gst) },
            ]}
            total={plan.totalWithGst}
            totalLabel="Total payable"
            action={
              member ? (
                <p className="rounded-tile bg-ink-50 p-3 text-caption text-ink-600">You already have KDC+ Plus. A new plan can be bought once it ends.</p>
              ) : (
                <>
                  <Button size="lg" className="w-full shadow-cta" disabled={busy} onClick={() => void pay(plan)}>
                    {busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
                    Pay {rupees(plan.totalWithGst)}
                  </Button>
                  <PayOutcome outcome={outcome} busy={busy} onRetry={() => void pay(plan)} onCheck={() => void checkAgain()} />
                </>
              )
            }
            note={member ? undefined : `Valid until ${date(addMonths(plan.months))}. It doesn’t renew on its own: we’ll remind you before it ends. The discount is live the moment this payment clears. Pay securely with UPI, cards, net banking or wallets.`}
          />
          {pending && !member ? <p className="mt-3 text-center text-caption text-ink-500">You have a {pending.plan?.name ?? ''} subscription waiting for payment.</p> : null}
        </aside>
      </div>
    </div>
  )
}

/* ================================================================ success */

function Success({ m, onView }: { m: MembershipView; onView: () => void }) {
  return (
    <section className="mx-auto max-w-xl overflow-hidden rounded-card bg-ink-900 p-8 text-center text-white shadow-lift">
      <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-gold-500 shadow-cta"><Sparkles className="size-8" /></span>
      <h1 className="mt-6 font-display text-[27px] leading-tight font-extrabold">Your subscription is active</h1>
      <p className="mt-2.5 text-body text-white/65">Every consultation, medicine order and test is now billed at the subscriber price. Nothing else to do.</p>
      <dl className="mt-6 space-y-2 rounded-tile bg-white/5 p-4 text-left text-body-sm ring-1 ring-inset ring-white/10">
        <div className="flex justify-between"><dt className="text-white/60">Plan</dt><dd className="font-semibold">Plus · {m.plan?.name}</dd></div>
        <div className="flex justify-between"><dt className="text-white/60">Discount</dt><dd className="text-right font-semibold text-gold-300">{m.rates ? ratesText(m.rates) : `${m.discountPct}% on everything`}</dd></div>
        <div className="flex justify-between"><dt className="text-white/60">Valid until</dt><dd className="font-semibold">{date(m.renewsAt)}</dd></div>
      </dl>
      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        <Button asChild variant="gold" size="lg" className="shadow-cta"><Link href="/my">Start saving</Link></Button>
        <Button variant="ghost" size="lg" className="text-white hover:bg-white/10" onClick={onView}>View subscription</Button>
      </div>
    </section>
  )
}

/* ================================================================ manage */

function Manage({ m, plans, reload }: { m: MembershipView; plans: PlanView[]; reload: () => void }) {
  const plan = plans.find((p) => p.code === m.plan?.code)
  const saved = m.savings?.total ?? 0
  const entries = m.savings?.entries ?? []
  /** What the member actually paid (with GST), to compare the savings with. */
  const paid = Number(m.total ?? plan?.totalWithGst ?? m.price ?? 0)
  const byArea = m.savings?.byArea ?? entries.reduce<Record<BenefitArea, number>>((a, e) => ({ ...a, [e.area]: (a[e.area] ?? 0) + e.saved }), { consultations: 0, pharmacy: 0, diagnostics: 0 })
  const months = m.plan?.months ?? 12
  const pct = Math.min(100, Math.round(((m.daysLeft ?? 0) / (months * 30)) * 100))
  const [stopping, setStopping] = useState(false)
  const [busy, setBusy] = useState<'remind' | 'end' | null>(null)
  const [all, setAll] = useState(false)

  // The server's `autoRenew` flag: nothing charges a renewal, so it is the renewal-reminder preference.
  const remind = async (on: boolean) => {
    setBusy('remind')
    try {
      await setAutoRenew(on)
      toast.success(on ? 'Renewal reminder turned on' : 'Renewal reminder turned off', { description: `Your subscriber price continues until ${date(m.renewsAt)}` })
      reload()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(null)
    }
  }
  const end = async () => {
    setBusy('end')
    try {
      await endMembership()
      toast.success('Your subscription has ended')
      setStopping(false)
      reload()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <PageHero
        tone="gold"
        eyebrow={`KDC+ Plus · ${m.plan?.name ?? ''}`}
        title={<span className="tnum">{rupees(saved)} saved</span>}
        subtitle={`Since ${date(m.startedAt)}, across ${entries.length} bills — ${!paid ? 'a gift from KDC+.' : saved >= paid ? `already ${rupees(saved - paid)} more than the ${rupees(paid)} you paid.` : `${rupees(paid - saved)} away from paying for itself.`}`}
        aside={
          <div className="w-full rounded-tile bg-white/10 p-4 ring-1 ring-inset ring-white/15 sm:w-72">
            <div className="flex items-center justify-between">
              <Badge tone="vital" dot>Active</Badge>
              <span className="text-caption text-white/70">{m.rates ? `Up to ${Math.max(...BENEFITS.map((b) => m.rates![b.area]))}% off` : `${m.discountPct}% off every bill`}</span>
            </div>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gold-300" style={{ width: `${pct}%` }} /></div>
            <div className="mt-2 flex justify-between text-caption text-white/70">
              <span className="tnum">{m.daysLeft} days left</span>
              <span>Valid until {date(m.renewsAt)}</span>
            </div>
          </div>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        {BENEFITS.map((b) => (
          <StatTile key={b.area} label={b.label} value={rupees(byArea[b.area] ?? 0)} hint={`${m.rates?.[b.area] ?? m.discountPct}% off every bill`} tone="vital" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <Section className="min-w-0" title={<span className="inline-flex items-center gap-2"><TrendingUp className="size-4 text-ink-400" />Savings history</span>} description="Every bill the subscription reduced." padded={false}>
          <p className="mx-5 mb-3 flex items-start gap-2 rounded-tile bg-gold-50 px-3 py-2 text-caption text-gold-700 sm:mx-6">
            <Sparkles className="mt-px size-3.5 shrink-0" /> Applied automatically at checkout. Every line below was already discounted when you paid.
          </p>
          {entries.length === 0 ? (
            <p className="px-6 pb-6 text-body-sm text-ink-500">No savings yet. Your subscriber price applies to your next consultation, order or test.</p>
          ) : (
            <ul className="divide-y divide-ink-50 border-t border-ink-50">
              {(all ? entries : entries.slice(0, 8)).map((e, i) => {
                const Icon = AREA_ICON[e.area] ?? Sparkles
                const href = codeHref(e.source)
                const row = (
                  <>
                    <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-ink-50 text-ink-500"><Icon className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body-sm font-semibold text-ink-900">{e.label}</span>
                      <span className="tnum block text-caption text-ink-400">{date(e.at)} · billed {rupees(e.listed - e.saved)} instead of {rupees(e.listed)}</span>
                    </span>
                    <span className="tnum shrink-0 text-body-sm font-bold text-vital-700">− {rupees(e.saved)}</span>
                  </>
                )
                return (
                  <li key={`${e.source}-${i}`}>
                    {href ? <Link href={href} className="flex items-center gap-3 px-5 py-3 hover:bg-ink-50/60 sm:px-6">{row}</Link> : <div className="flex items-center gap-3 px-5 py-3 sm:px-6">{row}</div>}
                  </li>
                )
              })}
            </ul>
          )}
          {entries.length > 8 ? (
            <div className="border-t border-ink-50 p-3 text-center">
              <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${entries.length}`}</Button>
            </div>
          ) : <div className="h-2" />}
        </Section>
        <aside className="space-y-5 lg:sticky lg:top-20">
          <Section title="Subscription">
            <dl className="space-y-2.5 text-body-sm">
              {(
                [
                  ['Plan', `Plus · ${m.plan?.name ?? ''}`],
                  ['Started', date(m.startedAt)],
                  ['Valid until', date(m.renewsAt)],
                  ['Renewal reminder', m.autoRenew ? 'On' : 'Off'],
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-ink-500">{k}</dt><dd className="font-medium text-ink-800">{v}</dd></div>
              ))}
              <div className="flex justify-between gap-3 border-t border-dashed border-ink-100 pt-2.5"><dt className="font-semibold text-ink-700">You paid</dt><dd className="tnum font-bold text-ink-900">{rupees(paid)}</dd></div>
            </dl>
            <p className="mt-3 text-caption text-ink-500">
              KDC+ Plus doesn’t renew or charge you automatically. {m.autoRenew ? 'We’ll remind you to renew 7 days before it ends.' : 'Renewal reminders are off.'}
            </p>
            <div className="mt-4 grid gap-2">
              <Button variant="secondary" onClick={() => void remind(!m.autoRenew)} disabled={busy !== null}>
                {busy === 'remind' ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                {m.autoRenew ? 'Turn off renewal reminder' : 'Remind me to renew'}
              </Button>
              <Button asChild variant="ghost"><Link href="/my/subscription?view=plans">Compare plans <ChevronRight /></Link></Button>
              <Button variant="ghost" className="text-critical-700 hover:bg-critical-50" onClick={() => setStopping(true)}>End subscription now</Button>
            </div>
          </Section>
        </aside>
      </div>
      <Dialog open={stopping} onOpenChange={(o) => busy === null && setStopping(o)}>
        <DialogContent title="End KDC+ Plus now?">
          <DialogBody className="flex items-start gap-3 text-body-sm text-ink-600">
            <CalendarClock className="mt-0.5 size-5 shrink-0 text-caution-600" />
            <p>{`Your subscriber price stops today instead of on ${date(m.renewsAt)}, and prices return to normal. There’s no refund for the days left. Your savings history stays. This can’t be undone.`}</p>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setStopping(false)} disabled={busy !== null}>Keep subscription</Button>
            <Button variant="destructive" onClick={() => void end()} disabled={busy !== null}>
              {busy === 'end' ? <Loader2 className="animate-spin" /> : null}End subscription
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ================================================================ ended */

function Ended({ m, plans, onPlans, onPaid }: { m: MembershipView; plans: PlanView[]; onPlans: () => void; onPaid: () => void }) {
  const plan = plans.find((p) => p.code === m.plan?.code) ?? plans.find((p) => p.isBest) ?? plans[0]
  const saved = m.savings?.total ?? 0
  const { busy, outcome, pay, checkAgain } = usePay(onPaid)
  return (
    <>
      <PageHeader title="KDC+ Plus" />
      <section className="mx-auto max-w-xl rounded-card bg-white p-8 text-center shadow-card">
        <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-caution-50 text-caution-600"><CalendarClock className="size-8" /></span>
        <h1 className="mt-6 font-display text-[23px] leading-tight font-extrabold text-ink-900">Your subscription has ended</h1>
        <p className="mt-2.5 text-body text-ink-500">Consultations, medicines and tests are back at the regular price. Your records and history are untouched.</p>
        <div className="mt-6 rounded-tile bg-vital-50/60 p-5">
          <p className="text-caption font-semibold tracking-[.09em] text-ink-400 uppercase">While it was active</p>
          <p className="tnum mt-1.5 font-display text-[28px] leading-none font-extrabold text-vital-700">{rupees(saved)}</p>
          <p className="mt-1.5 text-body-sm text-ink-500">saved across {m.savings?.entries.length ?? 0} bills</p>
        </div>
        {plan ? (
          <div className="mt-6 grid gap-2">
            <Button size="lg" className="shadow-cta" disabled={busy} onClick={() => void pay(plan)}>
              {busy ? <Loader2 className="animate-spin" /> : null}Renew for {rupees(plan.totalWithGst)}
            </Button>
            <p className="text-caption text-ink-400">{plan.name} · {rupees(plan.price)} + GST</p>
            <Button variant="ghost" onClick={onPlans}>See other plans</Button>
            <PayOutcome outcome={outcome} busy={busy} onRetry={() => void pay(plan)} onCheck={() => void checkAgain()} />
          </div>
        ) : null}
      </section>
    </>
  )
}
