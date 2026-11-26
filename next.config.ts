import type { NextConfig } from 'next'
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
 * The patient portal (/my) also pays through Razorpay Checkout (its script and
 * frame) and joins video and audio consultations on LiveKit (KDC_LIVEKIT_URL, the
 * same wss:// server the apps use), so its policy adds exactly those origins.
 */
const RAZORPAY = { script: 'https://checkout.razorpay.com', frame: 'https://api.razorpay.com https://checkout.razorpay.com', connect: 'https://api.razorpay.com https://lumberjack.razorpay.com' }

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

function contentSecurityPolicy(patient = false): string {
  const api = apiOrigin()
  const lk = patient ? liveKitOrigin() : ''
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}${patient ? ` ${RAZORPAY.script}` : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${api ? ` ${api}` : ''}${patient ? ' https://*.razorpay.com' : ''}`,
    "font-src 'self' data:",
    `connect-src 'self'${api ? ` ${api}` : ''}${isDev ? ' ws://localhost:* ws://127.0.0.1:*' : ''}${patient ? ` ${RAZORPAY.connect}${lk ? ` ${lk}` : ''}` : ''}`,
    `frame-src 'self' blob:${patient ? ` ${RAZORPAY.frame}` : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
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
        // The patient portal (and its sign-in, where patients start): Razorpay Checkout and LiveKit
        // calls, with the camera and microphone for this site only. Listed last, so it wins here.
        source: '/my/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy(true) },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(), payment=(self "https://api.razorpay.com" "https://checkout.razorpay.com")' },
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

export default nextConfig
