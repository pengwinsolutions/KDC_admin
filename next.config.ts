import type { NextConfig } from 'next'
import { PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from 'next/constants'
import path from 'node:path'
// @ts-expect-error: plain ESM helper shared with scripts/serve.mjs (no type declarations)
import { headersFor } from './scripts/security-headers.mjs'

/**
 * Fully client-side: `next build` writes a static export to out/ and every page renders in the
 * browser, talking to the KDC+ API directly (sign-in sessions live in the API's httpOnly cookie,
 * see src/lib/api/session.ts). `npm start` serves out/ with scripts/serve.mjs, which also answers
 * dynamic routes with their shells and sets the security headers (a static export can't).
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // No image optimisation server in a static export: images are served as they are.
  images: { unoptimized: true },
  turbopack: { root: path.resolve(__dirname) },
  outputFileTracingRoot: path.resolve(__dirname),
}

/**
 * A production build without the API address would quietly become the demo (any email signs in,
 * with every permission). Refuse it unless the demo is meant: KDC_ALLOW_DEMO=1.
 */
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD && !process.env.NEXT_PUBLIC_KDC_API_URL && process.env.KDC_ALLOW_DEMO !== '1') {
    throw new Error('NEXT_PUBLIC_KDC_API_URL is not set, so this build would be the demo. Set it, or set KDC_ALLOW_DEMO=1 to build the demo on purpose.')
  }
  if (phase === PHASE_PRODUCTION_SERVER) {
    // Normally the export is served by scripts/serve.mjs; if a host runs a Next server instead, it sends the same headers.
    const pairs = (p: string) => (headersFor(p) as [string, string][]).map(([key, value]) => ({ key, value }))
    return {
      ...nextConfig,
      headers: async () => [
        { source: '/:path*', headers: pairs('/') },
        { source: '/pharmacy-portal/:path*', headers: pairs('/pharmacy-portal') },
        { source: '/pharmacy-portal', headers: pairs('/pharmacy-portal') },
        { source: '/my/:path*', headers: pairs('/my') },
        { source: '/my', headers: pairs('/my') },
      ],
    }
  }
  // Exported only by `next build`: `next dev` stays a normal dev server, so /patients/<any id> works
  // there too (a dev server with output: 'export' refuses params generateStaticParams didn't list).
  return phase === PHASE_PRODUCTION_BUILD ? { ...nextConfig, output: 'export' } : nextConfig
}
