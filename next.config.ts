import type { NextConfig } from 'next'
import path from 'node:path'
// @ts-expect-error: plain ESM helper shared with scripts/serve.mjs (no type declarations)
import { headersFor } from './scripts/security-headers.mjs'

const isDev = process.env.NODE_ENV === 'development'
// Kept in the environment so the build's worker processes, started without `build` in their arguments, see it too.
if (process.argv.includes('build')) process.env.KDC_NEXT_BUILD = '1'
const isBuild = process.env.KDC_NEXT_BUILD === '1'

/**
 * A production build without the API address would quietly become the demo (any email signs in,
 * with every permission). Refuse it unless the demo is meant: KDC_ALLOW_DEMO=1.
 */
if (isBuild && !process.env.NEXT_PUBLIC_KDC_API_URL && process.env.KDC_ALLOW_DEMO !== '1') {
  throw new Error('NEXT_PUBLIC_KDC_API_URL is not set, so this build would be the demo. Set it, or set KDC_ALLOW_DEMO=1 to build the demo on purpose.')
}

const pairs = (p: string) => (headersFor(p) as [string, string][]).map(([key, value]) => ({ key, value }))

/**
 * Fully client-side: `next build` writes a static export to out/ and every page renders in the
 * browser, talking to the KDC+ API directly (sign-in sessions live in the API's httpOnly cookie,
 * see src/lib/api/session.ts). `npm start` serves out/ with scripts/serve.mjs, which also answers
 * dynamic routes with their shells and sets the security headers (a static export can't).
 *
 * Keep this a plain object, not a function: Hostinger wraps it to build a Next server instead (replacing `output`),
 * and drops everything a function would return, headers included (docs.hostinger.com/node.js/overview-1/next).
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // No image optimisation server in a static export: images are served as they are.
  images: { unoptimized: true },
  turbopack: { root: path.resolve(__dirname) },
  outputFileTracingRoot: path.resolve(__dirname),
  // Only for `next build`: `next dev` then opens /patients/<any id> (with output: 'export' it refuses params
  // generateStaticParams didn't list), and a host that runs `next start` isn't refused.
  ...(isBuild ? { output: 'export' as const } : {}),
  // For a host that runs a Next server; scripts/serve.mjs sends the same ones.
  ...(isDev
    ? {}
    : {
        headers: async () => [
          { source: '/:path*', headers: pairs('/') },
          { source: '/pharmacy-portal/:path*', headers: pairs('/pharmacy-portal') },
          { source: '/pharmacy-portal', headers: pairs('/pharmacy-portal') },
          { source: '/my/:path*', headers: pairs('/my') },
          { source: '/my', headers: pairs('/my') },
        ],
      }),
}

export default nextConfig
