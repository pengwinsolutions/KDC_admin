import type { FeatureFlag, Integration, IntegrationTestResult, IntegrationUpdate } from '@/types'
import { nowIso } from '@/lib/clock'
import { ApiError, audit, respond } from './core'

/** Demo only: providers as the server lists them, kept in memory (nothing is sent anywhere). */
const PROVIDERS: [Integration['key'], Integration['category'], string, string[], boolean][] = [
  ['sms.msg91', 'sms', 'MSG91 (SMS, DLT templates)', ['authKey'], true],
  ['email.smtp', 'email', 'SMTP email', ['username', 'password'], true],
  ['push.fcm', 'push', 'Firebase Cloud Messaging', ['serviceAccountJson'], true],
  ['maps.google', 'maps', 'Google Maps', ['serverKey'], false],
  ['payments.cashfree', 'payments', 'Cashfree Payments', ['secretKey'], true],
  ['video.livekit', 'video', 'LiveKit (video and audio consultations)', ['apiKey', 'apiSecret'], true],
  ['video.videosdk', 'video', 'VideoSDK (video and audio consultations)', ['apiKey', 'secretKey'], true],
  ['storage.local', 'storage', 'Local disk (development and single-server deployments)', [], true],
  ['storage.s3', 'storage', 'S3-compatible object storage', ['accessKeyId', 'secretAccessKey'], true],
]

const mask = (v: string) => (v.length >= 16 ? `••••${v.slice(-4)}` : '••••')

/** Server defaults for providers whose only settings are advanced (the backend fills these in too). */
const DEFAULT_CONFIG: Record<string, Record<string, unknown>> = { 'video.videosdk': { apiBaseUrl: 'https://api.videosdk.live' } }

const state: Integration[] = PROVIDERS.map(([key, category, label, secretFields, liveCheck]) => ({
  key, category, label, enabled: false, status: 'unconfigured', config: { ...DEFAULT_CONFIG[key] },
  secrets: Object.fromEntries(secretFields.map((f) => [f, { set: false, preview: null }])),
  liveCheck, note: 'Demo: nothing is sent to the provider.', lastCheckedAt: null, lastCheckResult: null, secretsRotatedAt: null, updatedAt: null,
}))

const find = (key: string) => {
  const i = state.find((x) => x.key === key)
  if (!i) throw new ApiError('Unknown integration', 404)
  return i
}
const complete = (i: Integration) => Object.values(i.secrets).every((s) => s.set) && Object.keys(i.config).length > 0

export const listIntegrations = () => respond(() => state.map((i) => ({ ...i })))

export const updateIntegration = (key: string, update: IntegrationUpdate) =>
  respond(() => {
    const i = find(key)
    if (update.config) i.config = { ...i.config, ...update.config }
    for (const [f, v] of Object.entries(update.secrets ?? {})) i.secrets[f] = v ? { set: true, preview: mask(v) } : { set: false, preview: null }
    if (update.enabled && !complete(i)) throw new ApiError('Fill in every field before enabling', 422, { enabled: ['Fill in every field before enabling'] })
    if (update.enabled !== undefined) i.enabled = update.enabled
    if (update.config || update.secrets) i.status = complete(i) ? 'unverified' : 'unconfigured'
    i.updatedAt = nowIso()
    audit(`Updated integration ${i.label}`, key)
    return { ...i }
  })

export const testIntegration = (key: string, to?: string) =>
  respond((): IntegrationTestResult => {
    const i = find(key)
    if (!complete(i)) throw new ApiError('Fill in the settings first', 422, { config: ['Fill in the settings first'] })
    const checks = [{ name: 'demo', ok: true, message: to ? `Demo: a test would be sent to ${to}` : 'Demo: settings look complete' }]
    i.status = 'valid'
    i.lastCheckedAt = nowIso()
    i.lastCheckResult = { ok: true, checks }
    return { ok: true, status: 'valid', verifiedWithProvider: false, checks }
  })

const flags: FeatureFlag[] = [
  ['consultations.video', ['patient', 'doctor'], 'Video consultations can be booked and joined'],
  ['consultations.audio', ['patient', 'doctor'], 'Audio consultations can be booked and joined'],
  ['consultations.clinic', ['patient', 'doctor'], 'In-clinic visits can be booked'],
  ['pharmacy', ['patient', 'admin'], 'Medicine ordering'],
  ['diagnostics', ['patient', 'admin'], 'Lab test booking'],
  ['diagnostics.home_collection', ['patient', 'agent', 'admin'], 'Home sample collection by field agents'],
  ['membership', ['patient', 'admin'], 'KDC+ Plus subscription plans'],
  ['payments.cash', ['patient', 'agent'], 'Cash on delivery or collection'],
  ['payments.upi_qr', ['agent'], 'UPI QR collection by agents'],
].map(([key, apps, description]) => ({ key: key as string, apps: apps as string[], description: description as string, enabled: true, defaultEnabled: true, updatedAt: null }))

export const listFeatureFlags = () => respond(() => flags.map((f) => ({ ...f })))

export const setFeatureFlag = (key: string, enabled: boolean) =>
  respond(() => {
    const f = flags.find((x) => x.key === key)
    if (!f) throw new ApiError('Unknown feature flag', 404)
    f.enabled = enabled
    f.updatedAt = nowIso()
    audit(`${enabled ? 'Turned on' : 'Turned off'} ${f.description}`, key)
    return { ...f }
  })
