// The panel's security headers (CSP, frame and HSTS rules), shared by scripts/serve.mjs and next.config.ts
// so the static server and a Next server send exactly the same ones.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const PROD = process.env.NODE_ENV !== 'development'


const origin = (raw, ws = false) => {
  if (!raw) return ''
  try {
    const u = new URL(raw)
    return ws ? `${u.protocol}//${u.host} ${u.protocol === 'wss:' ? 'https:' : 'http:'}//${u.host}` : u.origin
  } catch {
    return ''
  }
}
/**
 * The API address the pages were built with. `next build` reads it from the environment or, failing that,
 * .env.production; this server must allow the same origin in the CSP, or the browser blocks every API call.
 */
function builtApiUrl() {
  if (process.env.NEXT_PUBLIC_KDC_API_URL) return process.env.NEXT_PUBLIC_KDC_API_URL
  const file = resolve(import.meta.dirname, '..', '.env.production')
  if (!existsSync(file)) return ''
  const line = readFileSync(file, 'utf8').match(/^\s*NEXT_PUBLIC_KDC_API_URL\s*=\s*['"]?([^'"\s#]+)/m)
  return line ? line[1] : ''
}
/** The API (NEXT_PUBLIC_KDC_API_URL, as built) and the self-hosted LiveKit server, if any (KDC_LIVEKIT_URL). */
const API = origin(builtApiUrl())
const LIVEKIT = [
  'wss://*.livekit.cloud https://*.livekit.cloud',
  origin(process.env.KDC_LIVEKIT_URL, true),
  // VideoSDK: its REST API and signalling hosts (docs.videosdk.live/help_docs/firewall-setup).
  'https://api.videosdk.live wss://*.rm.videosdk.live https://*.rm.videosdk.live',
].filter(Boolean).join(' ')
// Cashfree checkout (patient portal): its JS SDK, and its modal, which the SDK opens by POSTing into an iframe.
const CASHFREE = { script: 'https://sdk.cashfree.com', other: 'https://*.cashfree.com' }

/**
 * Next's inline hydration scripts need script-src 'unsafe-inline' (no per-request nonces in a
 * static site). The Admin console and Partner portal talk only to the API; the patient portal (/my)
 * also pays through Cashfree and joins calls on LiveKit or VideoSDK.
 */
function csp(patient) {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${patient ? ` ${CASHFREE.script}` : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${API ? ` ${API}` : ''}${patient ? ` ${CASHFREE.other}` : ''}`,
    "font-src 'self' data:",
    `connect-src 'self'${API ? ` ${API}` : ''}${patient ? ` ${CASHFREE.other} ${LIVEKIT}` : ''}`,
    `frame-src 'self' blob:${patient ? ` ${CASHFREE.other}` : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self'${patient ? ` ${CASHFREE.other}` : ''}`,
    "frame-ancestors 'none'",
    ...(PROD ? ['upgrade-insecure-requests'] : []),
  ].join('; ')
}
const CSP = { admin: csp(false), patient: csp(true) }

/** [name, value] pairs for a request path. */
export function headersFor(path) {
  const out = []
  const set = (name, value) => out.push([name, value])
  const patient = path === '/my' || path.startsWith('/my/')
  set('Content-Security-Policy', patient ? CSP.patient : CSP.admin)
  set('X-Frame-Options', 'DENY')
  set('X-Content-Type-Options', 'nosniff')
  set('Referrer-Policy', 'strict-origin-when-cross-origin')
  set(
    'Permissions-Policy',
    patient
      ? 'camera=(self), microphone=(self), geolocation=(self), payment=(self "https://sdk.cashfree.com" "https://sandbox.cashfree.com" "https://api.cashfree.com")'
      : path.startsWith('/pharmacy-portal')
        ? 'camera=(), microphone=(), geolocation=(self), payment=()' // "Use my location" for the shop's map pin
        : 'camera=(), microphone=(), geolocation=(), payment=()',
  )
  if (PROD) set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains')
  return out
}

