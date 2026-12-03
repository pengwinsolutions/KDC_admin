import type { NextConfig } from 'next'
import { PHASE_PRODUCTION_BUILD } from 'next/constants'
import path from 'node:path'

const isDev = process.env.NODE_ENV === 'development'

/** The backend's origin (https://api.kdcplus.in), from NEXT_PUBLIC_KDC_API_URL; none in the demo build. */
function apiOrigin(): string {
  const url = process.env.NEXT_PUBLIC_KDC_API_URL
  if (!url) return ''
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}

/**
 * Content Security Policy, set here rather than with per-request nonces (which
 * would force every page to render dynamically): Next's app router needs inline
 * scripts for hydration, so scripts allow 'unsafe-inline', as its CSP guide shows
 * for a policy without nonces. Dev mode also needs 'unsafe-eval' (React's
 * debugging) and the hot-reload websocket. The Admin console and Partner portal
 * talk only to their own /session routes and the API. Images and PDFs from the
 * API are shown as blob: URLs.
 *
 * The patient portal (/my) also pays through Cashfree checkout (its JS SDK from sdk.cashfree.com, and
 * its modal and API on sandbox.cashfree.com / api.cashfree.com) and joins video and audio consultations on LiveKit (LiveKit Cloud, plus
 * KDC_LIVEKIT_URL: the same wss:// server the apps use) or VideoSDK (its REST API and regional
 * signalling servers, per its firewall guide; media itself is WebRTC, which CSP doesn't govern),
 * so its policy adds exactly those origins.
 */
// form: the SDK opens its modal by POSTing the payment session from this page into its iframe
// (sandbox.cashfree.com / api.cashfree.com …/pg/view/sessions/checkout); form-action 'self' alone blocks it (an empty modal).
const CASHFREE = { script: 'https://sdk.cashfree.com', frame: 'https://*.cashfree.com', connect: 'https://*.cashfree.com', form: 'https://*.cashfree.com' }

function liveKitOrigin(): string {
  const raw = process.env.KDC_LIVEKIT_URL
  if (!raw) return ''
  try {
    const u = new URL(raw)
    return `${u.protocol}//${u.host} ${u.protocol === 'wss:' ? 'https:' : 'http:'}//${u.host}`
  } catch {
    return ''
  }
}

/**
 * LiveKit Cloud projects, allowed on /my whatever KDC_LIVEKIT_URL says: the URL
 * itself is set at run time (Admin → Settings → Integrations), so a cloud project
 * changed there keeps working without a rebuild. A self-hosted server still needs
 * KDC_LIVEKIT_URL (build time) to match the configured URL.
 */
const LIVEKIT_CLOUD = 'wss://*.livekit.cloud https://*.livekit.cloud'

/** VideoSDK: api.videosdk.live and the signalling hosts *.rm.videosdk.live (docs.videosdk.live/help_docs/firewall-setup). */
const VIDEOSDK = 'https://api.videosdk.live wss://*.rm.videosdk.live https://*.rm.videosdk.live'

function contentSecurityPolicy(patient = false): string {
  const api = apiOrigin()
  const lk = patient ? [LIVEKIT_CLOUD, liveKitOrigin(), VIDEOSDK].filter(Boolean).join(' ') : ''
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}${patient ? ` ${CASHFREE.script}` : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${api ? ` ${api}` : ''}${patient ? ' https://*.cashfree.com' : ''}`,
    "font-src 'self' data:",
    `connect-src 'self'${api ? ` ${api}` : ''}${isDev ? ' ws://localhost:* ws://127.0.0.1:*' : ''}${patient ? ` ${CASHFREE.connect}${lk ? ` ${lk}` : ''}` : ''}`,
    `frame-src 'self' blob:${patient ? ` ${CASHFREE.frame}` : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self'${patient ? ` ${CASHFREE.form}` : ''}`,
    "frame-ancestors 'none'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ')
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The workspace has sibling apps with their own lockfiles; pin the root to this one.
  turbopack: { root: path.resolve(__dirname) },
  outputFileTracingRoot: path.resolve(__dirname),
  // An admin console must never be framed by another site (clickjacking), sniffed, or leak its URLs.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: contentSecurityPolicy() },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
          // HTTPS only from now on; production only, so local http://localhost isn't pinned to HTTPS.
          ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
        ],
      },
      {
        // The patient portal (and its sign-in, where patients start): Cashfree checkout and LiveKit
        // calls, with the camera and microphone for this site only. Listed last, so it wins here.
        source: '/my/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy(true) },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(), payment=(self "https://sdk.cashfree.com" "https://sandbox.cashfree.com" "https://api.cashfree.com")' },
        ],
      },
      {
        // The Partner portal: "Use my location" sets the shop's map pin (Store settings → Delivery area).
        source: '/pharmacy-portal/:path*',
        headers: [{ key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self), payment=()' }],
      },
    ]
  },
}

/**
 * A production build without the API address would quietly become the demo (any email signs in,
 * with every permission). Refuse it unless the demo is meant: KDC_ALLOW_DEMO=1.
 */
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD && !process.env.NEXT_PUBLIC_KDC_API_URL && process.env.KDC_ALLOW_DEMO !== '1') {
    throw new Error('NEXT_PUBLIC_KDC_API_URL is not set, so this build would be the demo. Set it, or set KDC_ALLOW_DEMO=1 to build the demo on purpose.')
  }
  return nextConfig
}
