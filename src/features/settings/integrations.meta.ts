import { CreditCard, HardDrive, Mail, MapPin, MessageSquare, Smartphone, Video, type LucideIcon } from 'lucide-react'
import type { Integration } from '@/types'

/**
 * How the panel presents each provider the server supports (src/modules/configuration/
 * integrations.registry.ts in the backend): labels, hints, which fields are uploads, and what a
 * test can send to. The server validates everything again; these only help people get it right.
 */

export interface ConfigField {
  name: string
  label: string
  kind?: 'text' | 'url' | 'number' | 'switch' | 'email'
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
]

export const PROVIDERS: Record<string, ProviderMeta> = {
  'payments.razorpay': {
    title: 'Razorpay',
    purpose: 'UPI, cards, net banking and wallets through Razorpay Checkout.',
    docs: 'https://dashboard.razorpay.com/app/website-app-settings/api-keys',
    config: [
      { name: 'keyId', label: 'Key ID', placeholder: 'rzp_test_XXXXXXXXXXXXXX', hint: 'Use a rzp_test_ key until you go live. Test keys never move real money.' },
      { name: 'baseUrl', label: 'API address', kind: 'url', placeholder: 'https://api.razorpay.com', advanced: true },
    ],
    secrets: [
      { name: 'keySecret', label: 'Key secret', hint: 'Shown once by Razorpay when you generate the key.' },
      { name: 'webhookSecret', label: 'Webhook secret', hint: 'The secret you typed when adding the webhook in Razorpay (at least 12 characters).' },
    ],
  },
  'payments.cashfree': {
    title: 'Cashfree Payments',
    purpose: 'UPI, cards, net banking and wallets through Cashfree. Checkout still uses Razorpay until the Cashfree integration is built.',
    docs: 'https://merchant.cashfree.com/merchants/pg/developers/api-keys',
    config: [
      { name: 'appId', label: 'App ID (client id)', placeholder: 'TEST1234567890abcdef', hint: 'From Cashfree → Developers → API keys. Use the Test App ID until you go live.' },
      { name: 'environment', label: 'Environment', placeholder: 'sandbox', hint: 'sandbox (test money) or production (real money).' },
      { name: 'apiVersion', label: 'API version', placeholder: '2023-08-01', advanced: true },
    ],
    secrets: [{ name: 'secretKey', label: 'Secret key', hint: 'Shown once by Cashfree when you generate the key (cfsk_ma_…).' }],
  },
  'video.videosdk': {
    title: 'VideoSDK.live',
    purpose: 'Video and audio consultations on VideoSDK.live. Consultations still run on LiveKit until the VideoSDK.live integration is built.',
    docs: 'https://app.videosdk.live/api-keys',
    config: [
      { name: 'apiKey', label: 'API key', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', hint: 'From VideoSDK.live → API keys.' },
      { name: 'apiEndpoint', label: 'API address', kind: 'url', placeholder: 'https://api.videosdk.live', advanced: true },
    ],
    secrets: [{ name: 'secret', label: 'Secret', hint: 'Signs the short-lived tokens the apps join calls with. Never leaves the server.' }],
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
    testTo: { label: 'Device token (optional)', placeholder: 'FCM registration token of a test phone', hint: 'Leave blank to check only the service account. With a token, a test push is sent to that phone.' },
  },
  'sms.msg91': {
    title: 'MSG91',
    purpose: 'Sign-in codes by SMS, with DLT-registered templates.',
    docs: 'https://control.msg91.com',
    config: [
      { name: 'senderId', label: 'Sender ID', placeholder: 'KDCPLS', hint: 'The 6-letter sender ID registered on DLT.' },
      { name: 'otpTemplateId', label: 'OTP template ID' },
      { name: 'otpVariable', label: 'Code variable in the template', placeholder: 'otp', advanced: true },
      { name: 'baseUrl', label: 'API address', kind: 'url', placeholder: 'https://control.msg91.com', advanced: true },
    ],
    secrets: [{ name: 'authKey', label: 'Auth key' }],
    testTo: { label: 'Mobile number', placeholder: '98765 43210', hint: 'A real SMS is sent to this number.' },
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
      { name: 'region', label: 'Region', placeholder: 'ap-south-1' },
      { name: 'endpoint', label: 'Endpoint', kind: 'url', placeholder: 'Blank for Amazon S3', nullable: true },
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
