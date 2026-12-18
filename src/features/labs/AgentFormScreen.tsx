'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, Bike, FlaskConical, Info, Lock, Save, Sparkles } from 'lucide-react'
import { ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { AGENT_SERVICES, changeAgentMobile, getFieldAgent, ID_PROOF_LABEL, registerFieldAgent, SERVICE_LABEL, servicesOf, updateFieldAgent, VEHICLE_LABEL, type AgentIdProof, type AgentInput, type AgentLogin, type AgentService, type AgentVehicle, type FieldAgentDetail } from '@/services/agents.service'
import { CITIES } from '@/services/reference.service'
import { ServiceAreaPicker } from './ServiceAreaPicker'
import { AgentLoginDialog } from './AgentLogin'
import { Dialog } from '@/components/ui/dialog'
import { passwordProblems } from '../auth/PasswordStrength'
import { generatePassword } from '../pharmacy/StaffManager'
import { can } from '@/store/session.store'
import { isoDay } from '../patients/shared'

const KEYS = ['name', 'mobile', 'mobileReason', 'password', 'email', 'city', 'services', 'capacityPerDay', 'vehicleType', 'vehicleNumber', 'idProofType', 'idProofLast4', 'emergencyName', 'emergencyRelation', 'emergencyPhone', 'removeEmergencyPhone', 'joinedOn', 'homePincode', 'servicePincodes'] as const
type Key = (typeof KEYS)[number]
type Values = Record<Key, string>

const digits = (s: string) => s.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '')
const pins = (s: string) => [...new Set(s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean))]
/** Skills are kept in the values as a comma list in AGENT_SERVICES order (so dirty-checking stays a string compare). */
const skillList = (s: string) => AGENT_SERVICES.filter((x) => s.split(',').includes(x))
const SKILL_HINT: Record<AgentService, string> = { sample_collection: 'Home sample collection for partner labs (Lab operations).', medicine_delivery: 'Delivers partner pharmacies’ medicine orders as a KDC+ delivery agent.' }

function fromAgent(a: FieldAgentDetail | null): Values {
  const p = a?.profile
  return {
    name: a?.name ?? '',
    mobile: '',
    /** Why the sign-in number is changing (editing only). */
    mobileReason: '',
    password: '',
    email: '',
    city: a?.city ?? '',
    services: skillList(servicesOf(a?.profile.services ?? a?.services).join(',')).join(','),
    capacityPerDay: String(p?.capacityPerDay ?? 8),
    vehicleType: p?.vehicleType ?? '',
    vehicleNumber: p?.vehicleNumber ?? '',
    idProofType: p?.idProofType ?? '',
    idProofLast4: p?.idProofLast4 ?? '',
    emergencyName: p?.emergencyName ?? '',
    emergencyRelation: p?.emergencyRelation ?? '',
    emergencyPhone: '',
    /** '1' when editing and the stored number should be removed. */
    removeEmergencyPhone: '',
    joinedOn: p?.joinedOn ?? (a ? '' : isoDay()),
    homePincode: p?.homePincode ?? '',
    servicePincodes: (p?.servicePincodes ?? []).join(', '),
  }
}

function validate(v: Values, editing: boolean): Partial<Record<Key, string>> {
  const e: Partial<Record<Key, string>> = {}
  if (v.name.trim().length < 2) e.name = 'At least 2 characters.'
  if (!v.city) e.city = 'Agents are assigned bookings in their city.'
  if (!skillList(v.services).length) e.services = 'Choose at least one: sample collection, medicine delivery or both.'
  if ((!editing || v.mobile.trim()) && !/^[6-9]\d{9}$/.test(digits(v.mobile))) e.mobile = 'A 10-digit Indian mobile number.'
  if (editing && v.mobile.trim()) {
    if (v.mobileReason.trim().length < 5) e.mobileReason = 'Say why the number is changing (at least 5 characters).'
    else if (v.mobileReason.length > 300) e.mobileReason = 'At most 300 characters.'
  }
  if (!editing) {
    const weak = passwordProblems(v.password, { mobile: digits(v.mobile), email: v.email.trim() || null })
    if (!v.password) e.password = 'Set a password: generate one, or type your own.'
    else if (weak.length) e.password = weak.join(' · ')
  }
  if (!editing && v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = 'Enter a valid email, or leave it empty.'
  const cap = Number(v.capacityPerDay)
  if (!Number.isInteger(cap) || cap < 1 || cap > 40) e.capacityPerDay = 'A whole number from 1 to 40.'
  if (v.vehicleNumber && !/^[A-Z0-9]{4,12}$/.test(v.vehicleNumber.replace(/[\s-]/g, '').toUpperCase())) e.vehicleNumber = 'A registration number like TS09EK4521.'
  if (v.idProofLast4 && !/^[A-Za-z0-9]{4}$/.test(v.idProofLast4.trim())) e.idProofLast4 = 'Exactly the last 4 characters — never the full ID number.'
  if (v.idProofLast4 && !v.idProofType) e.idProofType = 'Choose which document.'
  if (v.emergencyPhone && !/^[6-9]\d{9}$/.test(digits(v.emergencyPhone))) e.emergencyPhone = 'A 10-digit Indian mobile number.'
  if (v.homePincode && !/^[1-9]\d{5}$/.test(v.homePincode.trim())) e.homePincode = '6 digits.'
  const bad = pins(v.servicePincodes).filter((p) => !/^[1-9]\d{5}$/.test(p))
  if (bad.length) e.servicePincodes = `Not a pincode: ${bad.slice(0, 3).join(', ')}`
  if (v.joinedOn && v.joinedOn > isoDay()) e.joinedOn = 'Not in the future.'
  return e
}

function serverErrors(e: unknown): Partial<Record<Key, string>> {
  if (!(e instanceof ApiError)) return {}
  const out: Partial<Record<Key, string>> = {}
  for (const [k, m] of Object.entries(e.fields)) {
    const key = k.split('.')[0] as Key
    if (m?.[0] && (KEYS as readonly string[]).includes(key)) out[key] = m[0]
  }
  if (e.status === 409 && !Object.keys(out).length) out.mobile = e.message
  return out
}

function AgentForm({ agent }: { agent: FieldAgentDetail | null }) {
  const router = useRouter()
  const editing = Boolean(agent)
  const readOnly = !can('agents.edit')
  const initial = useMemo(() => fromAgent(agent), [agent])
  const [v, setV] = useState<Values>(initial)
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({})
  const [general, setGeneral] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [issued, setIssued] = useState<{ name: string; code: string; login: AgentLogin } | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const dirty = !saved && KEYS.some((k) => v[k] !== initial[k])
  const back = agent ? `/labs/agents/${encodeURIComponent(agent.code)}?tab=profile` : '/labs/agents'

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const set = (k: Key, value: string) => {
    setV((x) => ({ ...x, [k]: value }))
    setErrors((e) => ({ ...e, [k]: undefined }))
    setGeneral(null)
  }
  const leave = (e?: React.MouseEvent) => {
    if (dirty && !window.confirm('Discard your unsaved changes?')) {
      e?.preventDefault()
      return false
    }
    return true
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (busy || readOnly) return
    const problems = validate(v, editing)
    setErrors(problems)
    if (Object.keys(problems).length) {
      setGeneral(`Fix the ${Object.keys(problems).length === 1 ? 'highlighted field' : `${Object.keys(problems).length} highlighted fields`}.`)
      document.getElementById(`agent-${Object.keys(problems)[0]}`)?.focus()
      return
    }
    setBusy(true)
    try {
      const input: AgentInput = {
        name: v.name.trim(),
        city: v.city,
        capacityPerDay: Number(v.capacityPerDay),
        vehicleType: v.vehicleType as AgentVehicle | '',
        vehicleNumber: v.vehicleNumber.replace(/[\s-]/g, '').toUpperCase(),
        idProofType: v.idProofType as AgentIdProof | '',
        idProofLast4: v.idProofLast4.trim().toUpperCase(),
        emergencyName: v.emergencyName.trim(),
        emergencyRelation: v.emergencyRelation.trim(),
        ...(v.emergencyPhone ? { emergencyPhone: digits(v.emergencyPhone) } : editing && v.removeEmergencyPhone ? { emergencyPhone: null } : {}),
        joinedOn: v.joinedOn,
        homePincode: v.homePincode.trim(),
        servicePincodes: pins(v.servicePincodes),
        services: skillList(v.services),
        ...(editing ? {} : { mobile: digits(v.mobile), email: v.email.trim() || undefined, password: v.password }),
      }
      // The number first (the likeliest to be refused); once changed it's cleared, so a retry doesn't repeat it.
      const newMobile = agent && v.mobile.trim() ? digits(v.mobile) : null
      if (agent && newMobile) {
        await changeAgentMobile(agent.code, newMobile, v.mobileReason.trim())
        setV((x) => ({ ...x, mobile: '', mobileReason: '' }))
        toast.success('Mobile number changed · the agent is signed out and signs in with the new number')
      }
      const profileDirty = KEYS.some((k) => k !== 'mobile' && k !== 'mobileReason' && v[k] !== initial[k])
      const code = !agent ? (await registerFieldAgent(input)).code : profileDirty || !newMobile ? (await updateFieldAgent(agent.code, input)).code : agent.code
      setSaved(true)
      if (agent) {
        toast.success(`${input.name} updated`)
        router.push(`/labs/agents/${encodeURIComponent(code)}?tab=profile`)
      } else {
        toast.success(`${input.name} registered as ${code}`)
        // The sign-in details, once, to share with the agent; then their page.
        setIssued({ name: input.name, code, login: { username: input.mobile!, agentCode: code, password: v.password, generated: false } })
      }
    } catch (e) {
      const fields = serverErrors(e)
      setErrors(fields)
      setGeneral(Object.keys(fields).length ? 'The server found problems: see the highlighted fields.' : errorText(e))
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const field = (k: Key, label: string, props: React.ComponentProps<'input'> & { required?: boolean; hint?: string; span?: boolean } = {}) => {
    const { required, hint, span, className, ...rest } = props
    const id = `agent-${k}`
    const err = errors[k]
    return (
      <div className={cn(span && 'sm:col-span-2')}>
        <Label htmlFor={id}>
          {label}
          {required && !readOnly ? <span className="text-critical-600"> *</span> : null}
        </Label>
        <Input id={id} value={v[k]} onChange={(e) => set(k, e.target.value)} disabled={readOnly || busy} aria-invalid={Boolean(err)} aria-describedby={err ? `${id}-err` : hint ? `${id}-hint` : undefined} className={className} {...rest} />
        {err ? <p id={`${id}-err`} className="mt-1 text-caption text-critical-700">{err}</p> : hint ? <p id={`${id}-hint`} className="mt-1 text-caption text-ink-400">{hint}</p> : null}
      </div>
    )
  }
  const select = (k: Key, label: string, options: { value: string; label: string }[], o: { required?: boolean; hint?: string; placeholder?: string } = {}) => (
    <div>
      <Label htmlFor={`agent-${k}`}>
        {label}
        {o.required && !readOnly ? <span className="text-critical-600"> *</span> : null}
      </Label>
      <Select id={`agent-${k}`} value={v[k]} onValueChange={(x) => set(k, x)} options={options} placeholder={o.placeholder ?? 'Choose'} ariaLabel={label} invalid={Boolean(errors[k])} disabled={readOnly || busy} />
      {errors[k] ? <p className="mt-1 text-caption text-critical-700">{errors[k]}</p> : o.hint ? <p className="mt-1 text-caption text-ink-400">{o.hint}</p> : null}
    </div>
  )
  const cities: string[] = CITIES.map((c) => c.city)
  const cityOptions = (v.city && !cities.includes(v.city) ? [v.city, ...cities] : cities).map((c) => ({ value: c, label: c }))

  return (
    <form onSubmit={submit} noValidate>
      <Link href={back} onClick={leave} className="mb-2 inline-flex items-center gap-1 text-body-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />
        {agent ? agent.name : 'Field & delivery agents'}
      </Link>
      <PageHeader title={agent ? `Edit ${agent.name}` : 'Register field agent'} description={agent ? `${agent.code}. Changes are recorded in the agent’s activity log.` : 'They sign in to the KDC+ Agent app with this mobile number and the password you set, and are given home collections and/or medicine deliveries in their city.'} />
      {readOnly ? (
        <p className="mb-4 flex items-center gap-2 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600"><Lock className="size-4" />Editing needs the Field agents edit permission.</p>
      ) : null}
      {general ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{general}</p> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <Panel title="Identity and contact">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {field('name', 'Full name', { required: true, maxLength: 120, autoComplete: 'off', placeholder: 'e.g. Ravi Kumar', span: true })}
              {editing ? (
                <>
                  {field('mobile', 'Mobile', { type: 'tel', inputMode: 'tel', maxLength: 14, className: 'tnum', autoComplete: 'off', placeholder: `Unchanged (${agent!.mobile ?? 'none'})`, hint: 'Their sign-in number. Enter a new one to change it: they’re signed out everywhere and sign in with it and the same password.' })}
                  {v.mobile.trim() ? field('mobileReason', 'Reason for the new number', { required: true, maxLength: 300, autoComplete: 'off', placeholder: 'e.g. Agent changed SIM; confirmed on a call', span: true }) : null}
                </>
              ) : (
                field('mobile', 'Mobile', { required: true, type: 'tel', inputMode: 'tel', maxLength: 14, placeholder: '98765 43210', className: 'tnum', hint: 'They sign in with this number.' })
              )}
              {editing ? null : (
                <div>
                  <Label htmlFor="agent-password">
                    App password{!readOnly ? <span className="text-critical-600"> *</span> : null}
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="agent-password"
                      type={showPassword ? 'text' : 'password'}
                      value={v.password}
                      onChange={(e) => set('password', e.target.value)}
                      disabled={readOnly || busy}
                      autoComplete="new-password"
                      maxLength={128}
                      className="font-mono"
                      aria-invalid={Boolean(errors.password)}
                      aria-describedby={errors.password ? 'agent-password-err' : 'agent-password-hint'}
                    />
                    <Button type="button" variant="secondary" onClick={() => setShowPassword((x) => !x)} disabled={readOnly || busy} aria-pressed={showPassword}>
                      {showPassword ? 'Hide' : 'Show'}
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => (set('password', generatePassword()), setShowPassword(true))} disabled={readOnly || busy}>
                      <Sparkles />
                      Generate
                    </Button>
                  </div>
                  {errors.password ? (
                    <p id="agent-password-err" className="mt-1 text-caption text-critical-700">{errors.password}</p>
                  ) : (
                    <p id="agent-password-hint" className="mt-1 text-caption text-ink-400">Their username is the mobile number. Only admins can change the password: reset it from the agent’s page.</p>
                  )}
                </div>
              )}
              {editing ? null : field('email', 'Email', { type: 'email', inputMode: 'email', maxLength: 191, placeholder: 'Optional', autoComplete: 'off' })}
              {select('city', 'City', cityOptions, { required: true, hint: 'Bookings are assigned by city.' })}
              {field('joinedOn', 'Joined on', { type: 'date', max: isoDay(), className: 'tnum' })}
            </div>
          </Panel>

          <Panel title="Work" description="Capacity drives the board’s utilisation and the Overloaded view.">
            <fieldset className="mb-4" aria-describedby={errors.services ? 'agent-services-err' : undefined}>
              <legend className="mb-1.5 text-body-sm font-medium text-ink-800">
                Skills{!readOnly ? <span className="text-critical-600"> *</span> : null}
              </legend>
              <div id="agent-services" tabIndex={-1} className="grid grid-cols-1 gap-2 outline-none sm:grid-cols-2">
                {AGENT_SERVICES.map((k) => {
                  const on = skillList(v.services).includes(k)
                  const Icon = k === 'sample_collection' ? FlaskConical : Bike
                  return (
                    <label key={k} className={cn('flex cursor-pointer items-start gap-2.5 rounded-tile px-3 py-2.5 ring-1 ring-inset transition-colors', on ? 'bg-brand-50 ring-brand-300' : 'ring-ink-100 hover:bg-ink-50', (readOnly || busy) && 'cursor-default opacity-70', errors.services && 'ring-critical-300')}>
                      <Checkbox
                        checked={on}
                        disabled={readOnly || busy}
                        onCheckedChange={(c) => set('services', skillList(v.services).filter((x) => x !== k).concat(c === true ? [k] : []).join(','))}
                        aria-label={SERVICE_LABEL[k]}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-body-sm font-medium text-ink-800"><Icon className="size-4 text-ink-400" aria-hidden />{SERVICE_LABEL[k]}</span>
                        <span className="block text-caption text-ink-500">{SKILL_HINT[k]}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
              {errors.services ? <p id="agent-services-err" className="mt-1 text-caption text-critical-700">{errors.services}</p> : <p className="mt-1 text-caption text-ink-400">Lab bookings go only to sample collectors; pharmacies and KDC+ can give medicine orders only to delivery agents in the pharmacy’s city.</p>}
            </fieldset>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {field('capacityPerDay', 'Capacity per day', { required: true, type: 'number', min: 1, max: 40, inputMode: 'numeric', className: 'tnum', hint: 'Home collections they can take in a day (lab jobs).' })}
              {field('homePincode', 'Home pincode', { inputMode: 'numeric', maxLength: 6, className: 'tnum', placeholder: '500034' })}
              {select('vehicleType', 'Vehicle', [{ value: '', label: 'Not recorded' }, ...Object.entries(VEHICLE_LABEL).map(([value, label]) => ({ value, label }))], { placeholder: 'Not recorded' })}
              {field('vehicleNumber', 'Vehicle number', { maxLength: 16, placeholder: 'TS09EK4521', className: 'uppercase tnum' })}
            </div>
          </Panel>

          <Panel title="Service areas" description="The PIN codes this agent covers. New home collections there are assigned to them automatically (the nearest covering agent first). None set: anywhere in their city.">
            <ServiceAreaPicker
              id="agent-servicePincodes"
              city={v.city}
              value={pins(v.servicePincodes)}
              onChange={(list) => set('servicePincodes', list.join(', '))}
              homePincode={v.homePincode.trim()}
              disabled={readOnly || busy}
              error={errors.servicePincodes}
            />
          </Panel>

          <Panel title="KYC" description="Record which document was checked and only its last 4 characters.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {select('idProofType', 'ID proof', [{ value: '', label: 'Not recorded' }, ...Object.entries(ID_PROOF_LABEL).map(([value, label]) => ({ value, label }))], { placeholder: 'Not recorded' })}
              {field('idProofLast4', 'Last 4 characters', { maxLength: 4, autoComplete: 'off', placeholder: '4821', className: 'tnum uppercase', hint: 'Never enter the full ID number.' })}
            </div>
          </Panel>

          <Panel title="Emergency contact">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {field('emergencyName', 'Name', { maxLength: 120, placeholder: 'e.g. Lakshmi' })}
              {field('emergencyRelation', 'Relation', { maxLength: 40, placeholder: 'Spouse' })}
              {field('emergencyPhone', 'Phone', { type: 'tel', inputMode: 'tel', maxLength: 14, className: 'tnum', disabled: readOnly || busy || Boolean(v.removeEmergencyPhone), placeholder: editing && agent?.profile.emergencyPhone ? (v.removeEmergencyPhone ? 'Will be removed' : `Unchanged (${agent.profile.emergencyPhone})`) : '98765 43210', hint: editing && agent?.profile.emergencyPhone ? 'Leave empty to keep the current number.' : undefined })}
              {editing && agent?.profile.emergencyPhone ? (
                <label className="flex items-center gap-2 text-body-sm text-ink-700 sm:col-span-3">
                  <Checkbox checked={Boolean(v.removeEmergencyPhone)} disabled={readOnly || busy} onCheckedChange={(c) => setV((x) => ({ ...x, removeEmergencyPhone: c === true ? '1' : '', emergencyPhone: c === true ? '' : x.emergencyPhone }))} aria-label="Remove the current emergency phone" />
                  Remove the current number ({agent.profile.emergencyPhone})
                </label>
              ) : null}
            </div>
          </Panel>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Panel title={editing ? 'Good to know' : 'After you register'}>
            <ul className="list-disc space-y-1.5 pl-4 text-body-sm text-ink-600">
              {editing ? (
                <>
                  <li>Deactivate or activate from the agent’s page; jobs already assigned stay with them.</li>
                  <li>Changing the city doesn’t move assigned jobs.</li>
                  <li>A new mobile number is audited with the reason; the agent keeps their password.</li>
                </>
              ) : (
                <>
                  <li>They sign in to the KDC+ Agent app with their mobile number (or agent ID) and the password you set.</li>
                  <li>Ops assign home collections to sample collectors from Lab operations.</li>
                  <li>Delivery agents can be given packed medicine orders by the pharmacy or KDC+.</li>
                  <li>Cash they collect shows on the board until deposited.</li>
                </>
              )}
            </ul>
          </Panel>
          <p className="flex gap-2 rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-500"><Info className="mt-0.5 size-3.5 shrink-0" />Every change is recorded in the audit log with your name.</p>
        </aside>
      </div>

      {!readOnly ? (
        <div className="sticky bottom-0 z-20 mt-4 rounded-card bg-white/95 shadow-[0_-1px_0_var(--color-ink-100),0_-8px_24px_rgba(15,23,42,.06)] backdrop-blur">
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
            <span className="mr-auto text-caption text-ink-400">{dirty ? 'Unsaved changes' : editing ? 'No changes' : ''}</span>
            <Button variant="secondary" onClick={() => { if (leave()) router.push(back) }} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy || (editing && !dirty)}>
              <Save />
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Register agent'}
            </Button>
          </div>
        </div>
      ) : null}
      <Dialog open={issued !== null} onOpenChange={(o) => !o && issued && router.push(`/labs/agents/${encodeURIComponent(issued.code)}`)}>
        {issued ? <AgentLoginDialog name={issued.name} login={issued.login} onDone={() => router.push(`/labs/agents/${encodeURIComponent(issued.code)}`)} /> : null}
      </Dialog>
    </form>
  )
}

export function NewAgentScreen() {
  return <AgentForm agent={null} />
}

export function EditAgentScreen({ code }: { code: string }) {
  const fetcher = useCallback(() => getFieldAgent(code), [code])
  const res = useResource(fetcher, code)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data)
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-8 w-64" />
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 w-full" />)}
      </div>
    )
  return <AgentForm key={res.data.code} agent={res.data} />
}
