import { Bot, CreditCard, HardDrive, Mail, MapPin, MessageSquare, Smartphone, Video, type LucideIcon } from 'lucide-react'
import type { Integration, Option } from '@/types'

/**
 * How the panel presents each provider the server supports (src/modules/configuration/
 * integrations.registry.ts in the backend): labels, hints, which fields are uploads, and what a
 * test can send to. The server validates everything again; these only help people get it right.
 */

export interface ConfigField {
  name: string
  label: string
  kind?: 'text' | 'url' | 'number' | 'switch' | 'email' | 'select'
  /** For kind 'select': the values offered. */
  options?: Option[]
  placeholder?: string
  hint?: string
  /** Blank saves null (an optional value). */
  nullable?: boolean
  /** Has a server default; shown under "Advanced", and blank leaves it as it is. */
  advanced?: boolean
}

export interface SecretField {
  name: string
  label: string
  hint?: string
  multiline?: boolean
  /** Can be loaded from a file (e.g. Firebase's service-account JSON). */
  file?: { accept: string; label: string }
}

export interface ProviderMeta {
  title: string
  purpose: string
  docs?: string
  config: ConfigField[]
  secrets: SecretField[]
  /** What a test can deliver to, if anything. */
  testTo?: { label: string; placeholder: string; hint: string }
}

export const CATEGORIES: { id: Integration['category']; title: string; description: string; icon: LucideIcon }[] = [
  { id: 'payments', title: 'Payments', description: 'Online payments for consultations, medicines, lab tests and subscriptions.', icon: CreditCard },
  { id: 'video', title: 'Video and audio calls', description: 'The media server for video and audio consultations.', icon: Video },
  { id: 'push', title: 'Push notifications', description: 'Alerts on patients’ and doctors’ phones, also when the app is closed.', icon: Smartphone },
  { id: 'sms', title: 'SMS', description: 'Sign-in codes and text alerts.', icon: MessageSquare },
  { id: 'email', title: 'Email', description: 'Receipts, invoices and account emails.', icon: Mail },
  { id: 'maps', title: 'Maps', description: 'Addresses, clinic locations and agent routes.', icon: MapPin },
  { id: 'storage', title: 'File storage', description: 'Prescriptions, lab reports, documents and photos.', icon: HardDrive },
  { id: 'ai', title: 'AI assistant', description: 'The chat assistant in the patient app.', icon: Bot },
]

export const PROVIDERS: Record<string, ProviderMeta> = {
  'ai.anthropic': {
    title: 'Anthropic Claude',
    purpose: 'Answers patients’ questions in the patient app’s chat (app help, their own bookings and orders, general health information; it never diagnoses or prescribes). Patients’ chat messages are sent to Anthropic, with their name and their recent appointments, lab bookings and medicine orders (including the family member’s name).',
    docs: 'https://console.anthropic.com/settings/keys',
    config: [],
    secrets: [{ name: 'apiKey', label: 'API key', hint: 'console.anthropic.com → API keys: create a key (sk-ant-…). Usage is billed to that Anthropic account; set a spend limit there.' }],
  },
  'payments.cashfree': {
    title: 'Cashfree Payments',
    purpose: 'UPI, cards, net banking and wallets through Cashfree Payments.',
    docs: 'https://merchant.cashfree.com/merchants/pg/developers/api-keys',
    config: [
      { name: 'appId', label: 'App ID (Client ID)', placeholder: 'TEST1234567890abcdef', hint: 'Cashfree dashboard → Developers → API Keys. Use the Test App ID until you go live.' },
      {
        name: 'environment',
        label: 'Environment',
        kind: 'select',
        options: [
          { value: 'sandbox', label: 'Sandbox (test money)' },
          { value: 'production', label: 'Production (real money)' },
        ],
        placeholder: 'Choose an environment',
        hint: 'Sandbox with the Test App ID; production with the live one.',
      },
      { name: 'apiVersion', label: 'API version', placeholder: '2023-08-01', advanced: true },
      { name: 'baseUrl', label: 'API address', kind: 'url', placeholder: 'Blank: chosen from the environment', advanced: true },
    ],
    secrets: [{ name: 'secretKey', label: 'Secret Key', hint: 'Cashfree → Developers → API Keys. Also used to verify webhooks; never leaves the server.' }],
  },
  'video.videosdk': {
    title: 'VideoSDK.live',
    purpose: 'Video and audio consultations on VideoSDK.live. When enabled and tested, calls use VideoSDK instead of LiveKit.',
    docs: 'https://app.videosdk.live/api-keys',
    config: [{ name: 'apiBaseUrl', label: 'API address', kind: 'url', placeholder: 'https://api.videosdk.live', advanced: true }],
    secrets: [
      { name: 'apiKey', label: 'API Key', hint: 'app.videosdk.live → API Keys: copy the API key.' },
      { name: 'secretKey', label: 'Secret Key or generated token', hint: 'Recommended: app.videosdk.live → API Keys → the Secret of the same key; each call then gets its own short-lived token and the secret never leaves the server. Also accepted: a token generated in the dashboard (allow_join) — every call then shares that token until it expires.' },
    ],
  },
  'video.livekit': {
    title: 'LiveKit',
    purpose: 'Video and audio consultations. LiveKit Cloud or your own LiveKit server.',
    docs: 'https://cloud.livekit.io',
    config: [{ name: 'url', label: 'Server address', kind: 'url', placeholder: 'wss://your-project.livekit.cloud', hint: 'What the apps connect to: wss://. ws:// works only for a server on this machine (development).' }],
    secrets: [
      { name: 'apiKey', label: 'API key' },
      { name: 'apiSecret', label: 'API secret', hint: 'At least 32 characters.' },
    ],
  },
  'push.fcm': {
    title: 'Firebase Cloud Messaging',
    purpose: 'Push notifications to the patient, doctor and agent apps.',
    docs: 'https://console.firebase.google.com',
    config: [
      { name: 'projectId', label: 'Firebase project ID', placeholder: 'kdcplus-prod', hint: 'Filled in from the service account file.' },
      { name: 'baseUrl', label: 'FCM address', kind: 'url', placeholder: 'https://fcm.googleapis.com', advanced: true },
      { name: 'oauthUrl', label: 'Google sign-in address', kind: 'url', placeholder: 'https://oauth2.googleapis.com/token', advanced: true },
    ],
    secrets: [
      {
        name: 'serviceAccountJson',
        label: 'Service account (server key)',
        hint: 'Firebase → Project settings → Service accounts → Generate new private key. Lets the server send pushes; never leaves the server.',
        multiline: true,
        file: { accept: 'application/json,.json', label: 'Upload JSON file' },
      },
    ],
    testTo: { label: 'Send a test notification to (optional)', placeholder: '98765 43210', hint: 'A mobile number signed in to any KDC+ app (patient, doctor or agent) with notifications allowed: every such phone gets a test notification. Leave blank to check only the service account. A device token also works.' },
  },
  'sms.msg91': {
    title: 'MSG91',
    purpose: 'Sign-in codes by SMS, with DLT-registered templates.',
    docs: 'https://control.msg91.com',
    config: [
      { name: 'senderId', label: 'Sender ID', placeholder: 'KDCPLS', hint: 'The sender ID registered on DLT. Any value is accepted; leave blank to use the template’s sender.' },
      { name: 'otpTemplateId', label: 'OTP template ID' },
      { name: 'otpApi', label: 'This is an MSG91 OTP template (MSG91 → OTP), sent with the SendOTP API', kind: 'switch' },
      {
        name: 'otpVariable',
        label: 'Code variable name in the template',
        placeholder: 'otp',
        hint: 'Exactly as written in your MSG91 OTP template, without the ## and with the same capitals: OTP for ##OTP##, var1 for ##var1##. Wrong name = the SMS arrives without the code. Leave as otp to try the common names automatically.',
      },
      { name: 'baseUrl', label: 'API address', kind: 'url', placeholder: 'https://control.msg91.com', advanced: true },
    ],
    secrets: [{ name: 'authKey', label: 'Auth key' }],
    testTo: { label: 'Send a test SMS to', placeholder: '98765 43210', hint: 'A real SMS with a sample sign-in code is sent to this number through your MSG91 template, exactly as patients and doctors get it.' },
  },
  'email.smtp': {
    title: 'SMTP email',
    purpose: 'Any mail service that offers SMTP (Amazon SES, Zoho, Google Workspace…).',
    config: [
      { name: 'host', label: 'SMTP host', placeholder: 'email-smtp.ap-south-1.amazonaws.com' },
      { name: 'port', label: 'Port', kind: 'number', placeholder: '587' },
      { name: 'secure', label: 'Use TLS from the start (port 465)', kind: 'switch' },
      { name: 'requireTls', label: 'Require STARTTLS', kind: 'switch' },
      { name: 'fromName', label: 'From name', placeholder: 'KDC+' },
      { name: 'fromAddress', label: 'From address', kind: 'email', placeholder: 'no-reply@kdcplus.in' },
    ],
    secrets: [
      { name: 'username', label: 'Username' },
      { name: 'password', label: 'Password' },
    ],
    testTo: { label: 'Send a test email to (optional)', placeholder: 'you@kdcplus.in', hint: 'Leave blank to check only the sign-in.' },
  },
  'maps.google': {
    title: 'Google Maps',
    purpose: 'Maps and address search in the apps and this panel.',
    docs: 'https://console.cloud.google.com/google/maps-apis/credentials',
    config: [
      { name: 'androidKey', label: 'Android key (public)', placeholder: 'AIza…', nullable: true, hint: 'Restrict it to the KDC+ Android apps in Google Cloud.' },
      { name: 'iosKey', label: 'iOS key (public)', placeholder: 'AIza…', nullable: true },
      { name: 'webKey', label: 'Web key (public)', placeholder: 'AIza…', nullable: true, hint: 'Restrict it to this panel’s address.' },
    ],
    secrets: [{ name: 'serverKey', label: 'Server key', hint: 'Used only by the server (geocoding, distances).' }],
  },
  'storage.local': {
    title: 'Local disk',
    purpose: 'Files on the server’s own disk. For development and single-server setups.',
    config: [{ name: 'directory', label: 'Directory', placeholder: 'uploads' }],
    secrets: [],
  },
  'storage.s3': {
    title: 'S3-compatible storage',
    purpose: 'Amazon S3, Cloudflare R2, MinIO or any S3-compatible bucket.',
    config: [
      { name: 'bucket', label: 'Bucket' },
      { name: 'region', label: 'Region', placeholder: 'ap-south-1, or auto for R2' },
      { name: 'endpoint', label: 'Endpoint', kind: 'url', placeholder: 'Blank for Amazon S3; R2: https://<account-id>.r2.cloudflarestorage.com', nullable: true },
      { name: 'publicBaseUrl', label: 'Public address', kind: 'url', placeholder: 'Optional CDN address', nullable: true },
      { name: 'forcePathStyle', label: 'Path-style addresses (MinIO and most S3-compatible servers)', kind: 'switch' },
    ],
    secrets: [
      { name: 'accessKeyId', label: 'Access key ID' },
      { name: 'secretAccessKey', label: 'Secret access key' },
    ],
  },
}

export const STATUS: Record<Integration['status'], { label: string; tone: 'success' | 'pending' | 'danger' | 'neutral' }> = {
  valid: { label: 'Verified', tone: 'success' },
  unverified: { label: 'Not tested', tone: 'pending' },
  invalid: { label: 'Check failed', tone: 'danger' },
  unconfigured: { label: 'Not set up', tone: 'neutral' },
}
