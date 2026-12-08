'use client'
import { useState } from 'react'
import { Crown, History, Pencil, Plus, RotateCcw, Save, Stethoscope, Pill, FlaskConical, Trash2 } from 'lucide-react'
import { EmptyState, ErrorState, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { count, dateTime, rupee } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { cn } from '@/lib/utils'
import { MAX_DISCOUNT, createPlan, deletePlan, effectiveRate, getPlans, planRate, updatePlan, updatePlanConfig, type PlanInput } from '@/services/membership.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { BenefitArea, Plan, PlanConfig } from '@/types'

const AREAS: { area: BenefitArea; label: string; detail: string; icon: typeof Stethoscope; sample: number; sampleLabel: string }[] = [
  { area: 'consultations', label: 'Consultations', detail: 'Every video and in-person visit', icon: Stethoscope, sample: 800, sampleLabel: 'Video consultation' },
  { area: 'pharmacy', label: 'Pharmacy', detail: 'On medicine orders, over the regular price', icon: Pill, sample: 351, sampleLabel: 'Medicine order' },
  { area: 'diagnostics', label: 'Diagnostics', detail: 'Lab tests and home sample collection', icon: FlaskConical, sample: 699, sampleLabel: 'Lipid Profile' },
]

export function PlansScreen() {
  const { data, error, reload } = useResource(getPlans)

  if (error) return <Panel><ErrorState message={error} onRetry={reload} /></Panel>
  if (!data) return <div aria-busy><Skeleton className="mb-4 h-10 w-72" /><div className="grid grid-cols-1 gap-3 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-60 rounded-card" />)}</div></div>

  const fields = [
        { name: 'name', label: 'Plan name', required: true },
        { name: 'months', label: 'Billing period (months)', type: 'number', required: true, min: 1, max: 36 },
        { name: 'price', label: 'Price (₹)', type: 'number', required: true, min: 1, max: 100000 },
        { name: 'discount', label: 'Consultation discount (%)', type: 'number', required: true, min: 0, max: MAX_DISCOUNT, hint: '100% makes video and in-person consultations free' },
        { name: 'pharmacyDiscount', label: 'Pharmacy discount (%)', type: 'number', required: true, min: 0, max: MAX_DISCOUNT, hint: 'Off medicine orders (delivery fee still applies)' },
        { name: 'diagnosticsDiscount', label: 'Lab tests discount (%)', type: 'number', required: true, min: 0, max: MAX_DISCOUNT, hint: 'Off lab tests (home collection fee still applies)' },
        { name: 'tag', label: 'Card tag', placeholder: 'Best value' },
        { name: 'best', label: 'Highlight as best value', type: 'switch' },
        { name: 'active', label: 'On sale in the app', type: 'switch', full: true },
      ] as const

  const create = () =>
    openForm<PlanInput>({
      title: 'New subscription plan',
      description: 'Patients can buy it in the app as soon as it is on sale. Each discount is limited by that category’s maximum under “Discount by category”.',
      fields: [...fields],
      initial: { name: '', months: 12, price: 0, discount: 10, pharmacyDiscount: 10, diagnosticsDiscount: 10, tag: '', best: false, active: true },
      submitLabel: 'Create plan',
      onSubmit: async (v) => {
        await act(() => createPlan({ ...v, tag: v.tag || undefined }), `${v.name} plan created`)
        reload()
      },
    })

  const edit = (p: Plan) =>
    openForm<PlanInput>({
      title: `Edit ${p.name} plan`,
      description: 'Applies to new purchases and renewals. Existing subscribers keep their current period.',
      fields: [...fields],
      initial: { ...p, pharmacyDiscount: planRate(p, 'pharmacy'), diagnosticsDiscount: planRate(p, 'diagnostics'), tag: p.tag ?? '' },
      submitLabel: 'Save plan',
      onSubmit: async (v) => {
        await act(() => updatePlan(p.id, { ...v, tag: v.tag || undefined }), `${v.name} plan saved`)
        reload()
      },
    })

  const remove = (p: Plan) =>
    confirmAction({
      title: `Delete the ${p.name} plan?`,
      description: data.membersByPlan[p.id]
        ? `${count(data.membersByPlan[p.id])} active subscribers are on this plan, so it can't be deleted. Edit it and switch off "On sale in the app" to stop new purchases.`
        : 'It disappears from the patient app and this page. Only a plan nobody has ever bought can be deleted; otherwise take it off sale instead.',
      confirmLabel: 'Delete plan',
      destructive: true,
      onConfirm: async () => {
        await act(() => deletePlan(p.id), `${p.name} plan deleted`)
        reload()
      },
    })

  return (
    <>
      <PageHeader
        title="Subscription plans"
        description="Pricing and discounts for KDC+ Plus. The patient app reflects whatever is set here."
        actions={can('membership.edit') ? <Button onClick={create}><Plus />New plan</Button> : undefined}
      />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {data.plans.map((p) => (
          <article key={p.id} data-plan={p.id} className={cn('rounded-card bg-white p-5 shadow-tile', p.best && 'ring-2 ring-gold-400')}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-title-sm text-ink-900">{p.name}</h2>
                <p className="tnum text-caption text-ink-400">{count(data.membersByPlan[p.id] ?? 0)} active subscribers</p>
              </div>
              <div className="flex flex-wrap justify-end gap-1">
                {p.tag ? <StatusBadge label={p.tag} tone="gold" /> : null}
                {!p.active ? <StatusBadge label="Off sale" tone="neutral" /> : null}
              </div>
            </div>
            <p className="tnum mt-4 font-display text-title-xl text-ink-900" data-testid="plan-price">{rupee(p.price)}</p>
            <p className="tnum text-caption text-ink-500">{rupee(Math.round(p.price / p.months))} per month, billed every {p.months} months</p>
            <div className="mt-4 divide-y divide-gold-100 rounded-tile bg-gold-50 px-3.5">
              {AREAS.map(({ area, label, icon: Icon }) => {
                const pct = planRate(p, area)
                const capped = effectiveRate(p, data.config, area)
                return (
                  <div key={area} className="flex items-center justify-between gap-2 py-2">
                    <span className="flex items-center gap-1.5 text-body-sm text-ink-600"><Icon className="size-3.5 text-gold-600" />{label}</span>
                    <span className="text-right">
                      <span className="tnum font-display text-title-sm text-gold-700" data-testid={area === 'consultations' ? 'plan-discount' : `plan-discount-${area}`}>{pct === 100 ? 'Free' : `${pct}%`}</span>
                      {capped < pct ? <span className="block text-caption text-caution-700">{capped}% after category limit</span> : null}
                    </span>
                  </div>
                )
              })}
            </div>
            {can('membership.edit') ? (
              <div className="mt-4 flex gap-2">
                <Button variant="secondary" className="flex-1" onClick={() => edit(p)} aria-label={`Edit ${p.name} plan`}><Pencil />Edit plan</Button>
                <Button variant="destructive-soft" onClick={() => remove(p)} aria-label={`Delete ${p.name} plan`}><Trash2 />Delete</Button>
              </div>
            ) : null}
          </article>
        ))}
      </div>
      {/* Re-keying resets the draft whenever a save lands. */}
      <ConfigEditor key={JSON.stringify(data.config)} config={data.config} plans={data.plans} onSaved={reload} />
      <Panel title="Change history" description="Every plan and discount edit" className="mt-3">
        {data.history.length ? (
          <ul className="divide-y divide-ink-50">
            {data.history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-body-sm">
                <span className="flex min-w-0 items-center gap-2"><History className="size-4 shrink-0 text-ink-300" /><span className="font-medium text-ink-800">{h.subject}</span><span className="tnum text-ink-500">{h.detail}</span></span>
                <span className="tnum text-caption text-ink-400">{h.by} · {dateTime(h.at)}</span>
              </li>
            ))}
          </ul>
        ) : <EmptyState title="No edits yet" body="Plan and discount changes will be listed here." />}
      </Panel>
    </>
  )
}

function ConfigEditor({ config, plans, onSaved }: { config: PlanConfig; plans: Plan[]; onSaved: () => void }) {
  const [draft, setDraft] = useState<PlanConfig>(config)
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(draft) !== JSON.stringify(config)

  const setArea = (area: BenefitArea, value: number) => setDraft((d) => ({ ...d, discount: { ...d.discount, [area]: value } }))
  const clamp = (v: string) => Math.max(0, Math.min(MAX_DISCOUNT, Number(v) || 0))

  return (
    <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-2">
      <Panel title="Discount by category" description="The most any plan can take off each category (up to 100%). A plan’s own discount above this is limited to it.">
        <div className="space-y-4">
          {AREAS.map(({ area, label, detail, icon: Icon }) => (
            <div key={area}>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor={`rate-${area}`} className="flex min-w-0 items-center gap-2 font-medium text-ink-800"><Icon className="size-4 shrink-0 text-gold-600" />{label}</label>
                <div className="flex items-center gap-1.5">
                  <Input id={`rate-${area}`} aria-label={`${label} discount percent`} type="number" min={0} max={MAX_DISCOUNT} value={draft.discount[area]} onChange={(e) => setArea(area, clamp(e.target.value))} className="tnum h-8 w-16 text-right" />
                  <span className="text-ink-400">%</span>
                </div>
              </div>
              <p className="text-caption text-ink-400">{detail}</p>
              <input type="range" min={0} max={MAX_DISCOUNT} value={draft.discount[area]} onChange={(e) => setArea(area, clamp(e.target.value))} aria-label={`${label} discount slider`} className="kdc-range mt-1.5 w-full" style={{ ["--fill" as string]: `${(draft.discount[area] / MAX_DISCOUNT) * 100}%` }} />
            </div>
          ))}
          <div>
            <Label htmlFor="headline">Headline discount (%)</Label>
            <Input id="headline" type="number" value={Math.max(draft.discount.consultations, draft.discount.pharmacy, draft.discount.diagnostics)} readOnly disabled className="tnum w-32" />
            <p className="mt-1 text-caption text-ink-400">Follows the highest category discount above. Shown wherever the subscriber rate is explained.</p>
          </div>
        </div>
        {can('membership.edit') ? <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" disabled={!dirty || busy} onClick={() => setDraft(config)}><RotateCcw />Discard</Button>
          <Button
            disabled={!dirty || busy}
            onClick={() => {
              setBusy(true)
              fire(() => updatePlanConfig(draft), 'Category discounts saved', onSaved).finally(() => setBusy(false))
            }}
          >
            <Save />
            {busy ? 'Saving…' : 'Save discounts'}
          </Button>
        </div> : null}
      </Panel>
      <Panel title="What subscribers pay" description="Each plan's rate, capped by the category discount above">
        <div className="scrollbar-thin overflow-x-auto">
          <table className="tnum w-full min-w-[420px] text-body-sm">
            <thead>
              <tr className="text-caption text-ink-400">
                <th className="py-1.5 pr-3 text-left font-medium">Category</th>
                {plans.map((p) => <th key={p.id} className="px-2 py-1.5 text-right font-medium">{p.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {AREAS.map(({ area, label, sample, sampleLabel }) => (
                <tr key={area} className="border-t border-ink-50">
                  <td className="py-2 pr-3">
                    <div className="font-medium text-ink-800">{label}</div>
                    <div className="text-caption text-ink-400">{sampleLabel}, {rupee(sample)}</div>
                  </td>
                  {plans.map((p) => {
                    const rate = effectiveRate(p, draft, area)
                    return (
                      <td key={p.id} className="px-2 py-2 text-right">
                        <div className="font-medium text-ink-900" data-testid={`rate-${p.id}-${area}`}>{rate}% off</div>
                        <div className="text-caption text-ink-500">{rupee(Math.round(sample * (1 - rate / 100)))}</div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-caption text-ink-400"><Crown className="mt-px size-3.5 shrink-0 text-gold-600" />Preview updates as you adjust the sliders. Nothing changes for patients until you save.</p>
      </Panel>
    </div>
  )
}
